//! Where a tool's sign-in may send a request ([`AddressGuard`]), and the HTTP agent that keeps
//! to it ([`ToolAgents`]). These requests run in the app, outside the agent's sandbox, to
//! addresses a lawyer typed or a server's metadata named, so:
//!
//! - every URL is `https`, with a host, no user info and no fragment ([`AddressGuard::check`]);
//! - a host that is an IP address, or `localhost`, is refused when the address is loopback,
//!   private, link-local, CGNAT (`100.64.0.0/10`), unique-local, multicast, unspecified or
//!   broadcast ([`public`]);
//! - a name is resolved by the agent's own resolver ([`GuardResolver`]), which drops every such
//!   address before a connection is made, so a name that resolves to one, now or on the next
//!   lookup (DNS rebinding), reaches nothing. Through a proxy the proxy resolves the target (a
//!   firm's proxy, which may itself be on a private address): accepted;
//! - no redirect is followed (a 3xx is the caller's failure), each request has a timeout, and
//!   each answer's body is capped by the caller.
//!
//! `AddressGuard::Fake` (feature `test-support`) also lets plain `http` reach one origin on
//! `127.0.0.1`: the fake tool server's.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::Mutex;
use std::time::Duration;

use ureq::unversioned::resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver};
use ureq::unversioned::transport::{DefaultConnector, NextTimeout};
use ureq::{Agent, Proxy};
use url::{Host, Url};

use super::ToolSignInError;
use crate::config::ProxyChoice;
use crate::http::{CONNECT_TIMEOUT, Reply, SendBody, send_limited, tls};

/// The addresses a tool's sign-in may reach.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AddressGuard {
    /// Public `https` addresses only: the app's.
    Public,
    /// [`AddressGuard::Public`], and plain `http` to this one `http://127.0.0.1:<port>` origin
    /// (feature `test-support`): the fake tool server's.
    #[cfg(feature = "test-support")]
    Fake(Url),
}

/// A connection refused because every address of its host is a private one ([`public`]).
#[derive(Debug)]
pub(crate) struct PrivateAddress;

impl std::fmt::Display for PrivateAddress {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("the host is on a private address")
    }
}

impl std::error::Error for PrivateAddress {}

impl AddressGuard {
    /// `text` as a URL a request may go to, or why not. `what` names it in the error (never
    /// the URL itself).
    pub(crate) fn check(&self, text: &str, what: &str) -> Result<Url, ToolSignInError> {
        let refused = |why: &str| ToolSignInError::Refused(format!("{what}: {why}"));
        let url = Url::parse(text).map_err(|_not_url| refused("not a URL"))?;
        if !url.username().is_empty() || url.password().is_some() {
            return Err(refused("holds user info"));
        }
        if url.fragment().is_some() {
            return Err(refused("holds a fragment"));
        }
        if self.is_fake(&url) {
            return Ok(url);
        }
        if url.scheme() != "https" {
            return Err(refused("not https"));
        }
        let ok = match url.host() {
            None => false,
            Some(Host::Domain(name)) => {
                let name = name.trim_end_matches('.').to_ascii_lowercase();
                name != "localhost" && !name.ends_with(".localhost")
            }
            Some(Host::Ipv4(ip)) => public(IpAddr::V4(ip)),
            Some(Host::Ipv6(ip)) => public(IpAddr::V6(ip)),
        };
        if ok {
            Ok(url)
        } else {
            Err(refused("a local or private address"))
        }
    }

    /// Whether `url` is on the fake's origin.
    fn is_fake(&self, url: &Url) -> bool {
        match self {
            AddressGuard::Public => {
                let _ = url;
                false
            }
            #[cfg(feature = "test-support")]
            AddressGuard::Fake(origin) => url.origin() == origin.origin(),
        }
    }

    /// The fake's host and port, which the resolver lets through.
    fn fake_authority(&self) -> Option<(String, u16)> {
        match self {
            AddressGuard::Public => None,
            #[cfg(feature = "test-support")]
            AddressGuard::Fake(origin) => Some((
                origin.host_str()?.to_owned(),
                origin.port_or_known_default()?,
            )),
        }
    }
}

/// Whether a request may reach `ip`: not loopback, private (`10/8`, `172.16/12`,
/// `192.168/16`), link-local (`169.254/16`, `fe80::/10`), CGNAT (`100.64/10`), unique-local
/// (`fc00::/7`), multicast, unspecified, broadcast or `0/8`; an IPv4-mapped or -compatible IPv6
/// address is judged as its IPv4 one.
pub(crate) fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => public_v4(ip),
        IpAddr::V6(ip) => match ip.to_ipv4() {
            Some(v4) if !ip.is_loopback() && !ip.is_unspecified() => public_v4(v4),
            _ => public_v6(ip),
        },
    }
}

fn public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    let cgnat = a == 100 && (64..128).contains(&b);
    !(ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_multicast()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || a == 0
        || cgnat)
}

fn public_v6(ip: Ipv6Addr) -> bool {
    let first = ip.segments()[0];
    let unique_local = first & 0xfe00 == 0xfc00;
    let link_local = first & 0xffc0 == 0xfe80;
    !(ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() || unique_local || link_local)
}

/// Drops every address [`public`] refuses from a lookup, except the proxy's own (the firm's)
/// and the fake's; none left is [`PrivateAddress`].
#[derive(Debug)]
struct GuardResolver {
    fake: Option<(String, u16)>,
}

impl Resolver for GuardResolver {
    fn resolve(
        &self,
        uri: &ureq::http::Uri,
        config: &ureq::config::Config,
        timeout: NextTimeout,
    ) -> Result<ResolvedSocketAddrs, ureq::Error> {
        let found = DefaultResolver::default().resolve(uri, config, timeout)?;
        let host = uri.host().unwrap_or_default();
        let proxy = config
            .proxy()
            .is_some_and(|proxy| proxy.host().eq_ignore_ascii_case(host));
        let fake = self.fake.as_ref().is_some_and(|(fake, port)| {
            fake == host && found.iter().all(|addr| addr.port() == *port)
        });
        if proxy || fake {
            return Ok(found);
        }
        let mut kept = self.empty();
        for addr in found.iter().filter(|addr| public(addr.ip())) {
            kept.push(*addr);
        }
        if kept.is_empty() {
            return Err(ureq::Error::Other(Box::new(PrivateAddress)));
        }
        Ok(kept)
    }
}

/// The agent of the route asked last, made again when the route changes, as `http::Agents`
/// does for the connector.
pub(crate) struct ToolAgents {
    proxy: ProxyChoice,
    user_agent: String,
    guard: AddressGuard,
    last: Mutex<Option<(ProxyChoice, Agent)>>,
}

impl ToolAgents {
    pub(crate) fn new(proxy: ProxyChoice, user_agent: String, guard: AddressGuard) -> Self {
        Self {
            proxy,
            user_agent,
            guard,
            last: Mutex::new(None),
        }
    }

    /// The guard every URL passes.
    pub(crate) fn guard(&self) -> &AddressGuard {
        &self.guard
    }

    /// The agent for a request now: the resolver asked outside any lock; a refused route is an
    /// error, never a direct request.
    fn agent(&self) -> Result<Agent, String> {
        let choice = match &self.proxy {
            ProxyChoice::Resolve(resolver) => resolver
                .resolve()
                .map_err(|_refused| "the proxy setting is refused".to_owned())?,
            other => other.clone(),
        };
        let mut last = crate::connectors::lock(&self.last);
        if let Some((held, agent)) = &*last
            && *held == choice
        {
            return Ok(agent.clone());
        }
        let proxy = match &choice {
            ProxyChoice::Env => Proxy::try_from_env(),
            ProxyChoice::Fixed(url) => {
                Some(Proxy::new(url.as_str()).map_err(|_unsaid| "the proxy URL is not usable")?)
            }
            ProxyChoice::Direct | ProxyChoice::Resolve(_) => None,
        };
        let https_only = self.guard.fake_authority().is_none();
        let config = Agent::config_builder()
            .tls_config(tls())
            .proxy(proxy)
            .https_only(https_only)
            .max_redirects(0)
            .http_status_as_error(false)
            .user_agent(self.user_agent.as_str())
            .timeout_connect(Some(CONNECT_TIMEOUT))
            .build();
        let resolver = GuardResolver {
            fake: self.guard.fake_authority(),
        };
        let agent = Agent::with_parts(config, DefaultConnector::default(), resolver);
        *last = Some((choice, agent.clone()));
        Ok(agent)
    }

    /// One request to `url`, checked first ([`AddressGuard::check`]), within `timeout`, its
    /// body read up to `limit` bytes (`None`: not read). A redirect is returned as it is, for
    /// the caller to refuse. The error names the kind of failure, never the URL.
    pub(crate) fn send(
        &self,
        (method, url, what): (&str, &str, &str),
        headers: &[(&str, &str)],
        body: SendBody<'_>,
        timeout: Duration,
        limit: Option<u64>,
    ) -> Result<Reply, ToolSignInError> {
        let url = self.guard.check(url, what)?;
        let agent = self
            .agent()
            .map_err(|why| ToolSignInError::Network(format!("{what}: {why}")))?;
        send_limited(
            &agent,
            (method, url.as_str()),
            headers,
            body,
            timeout,
            limit,
        )
        .map_err(|why| ToolSignInError::Network(format!("{what}: {why}")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_public_addresses_pass() {
        for refused in [
            "127.0.0.1",
            "10.1.2.3",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "100.127.255.254",
            "0.0.0.0",
            "0.1.2.3",
            "255.255.255.255",
            "224.0.0.1",
            "::1",
            "::",
            "fc00::1",
            "fd12:3456::1",
            "fe80::1",
            "ff02::1",
            "::ffff:10.0.0.1",
            "::ffff:127.0.0.1",
        ] {
            assert!(!public(refused.parse().unwrap()), "{refused}");
        }
        for allowed in ["1.1.1.1", "100.63.0.1", "100.128.0.1", "2606:4700::1111"] {
            assert!(public(allowed.parse().unwrap()), "{allowed}");
        }
    }

    #[test]
    fn a_url_must_be_https_on_a_public_host() {
        let guard = AddressGuard::Public;
        assert!(guard.check("https://mcp.example.com/mcp", "x").is_ok());
        for refused in [
            "http://mcp.example.com/mcp",
            "https://localhost/mcp",
            "https://app.localhost./mcp",
            "https://127.0.0.1/mcp",
            "https://10.0.0.5/mcp",
            "https://[fd00::1]/mcp",
            "https://user:pass@mcp.example.com/",
            "https://mcp.example.com/#frag",
            "ftp://mcp.example.com/",
            "not a url",
        ] {
            let error = guard.check(refused, "the server").unwrap_err();
            assert!(matches!(error, ToolSignInError::Refused(_)), "{refused}");
            assert!(!error.to_string().contains("example"), "{error}");
        }
    }

    #[test]
    fn the_fake_guard_lets_its_own_origin_through_and_nothing_else() {
        let guard = AddressGuard::Fake(Url::parse("http://127.0.0.1:4000").unwrap());
        assert!(guard.check("http://127.0.0.1:4000/mcp", "x").is_ok());
        assert!(guard.check("http://127.0.0.1:4001/mcp", "x").is_err());
        assert!(guard.check("http://mcp.example.com/mcp", "x").is_err());
        assert!(guard.check("https://192.168.0.1/token", "x").is_err());
    }
}
