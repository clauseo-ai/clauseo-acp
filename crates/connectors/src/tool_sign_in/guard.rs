//! Where a tool's sign-in may send a request ([`AddressGuard`]), and the HTTP agent that keeps
//! to it ([`ToolAgents`]). These requests run in the app, outside the agent's sandbox, to
//! addresses a lawyer typed or a server's metadata named, so:
//!
//! - every URL is `https`, with a host, no user info and no fragment ([`AddressGuard::check`]);
//! - a host that is an IP address, or `localhost`, is refused when the address is loopback,
//!   private, link-local, CGNAT (`100.64.0.0/10`), benchmarking (`198.18.0.0/15`), IETF
//!   protocol (`192.0.0.0/24`), reserved (`240.0.0.0/4`), unique-local, site-local
//!   (`fec0::/10`), local-use NAT64 (`64:ff9b:1::/48`), multicast, unspecified or broadcast, or
//!   when it is NAT64 (`64:ff9b::/96`), 6to4 (`2002::/16`) or IPv4-mapped and its IPv4 address
//!   is ([`public`]);
//! - a name is resolved by the agent's own resolver ([`GuardResolver`], over the system's),
//!   which drops every such address before a connection is made, so a name that resolves to
//!   one, now or on the next lookup (DNS rebinding), reaches nothing, and of a mixed answer only
//!   the public addresses are tried. Through a proxy the proxy resolves the target (a firm's
//!   proxy, which may itself be on a private address): accepted;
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
/// `192.168/16`), link-local (`169.254/16`, `fe80::/10`), CGNAT (`100.64/10`), benchmarking
/// (`198.18/15`), IETF protocol (`192.0.0/24`), reserved (`240/4`, broadcast with it),
/// unique-local (`fc00::/7`), site-local (`fec0::/10`), local-use NAT64 (`64:ff9b:1::/48`),
/// multicast, unspecified or `0/8`. An IPv4-mapped or -compatible, NAT64 (`64:ff9b::/96`) or
/// 6to4 (`2002::/16`) IPv6 address is judged as the IPv4 address it carries.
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
    let [a, b, c, _] = ip.octets();
    let cgnat = a == 100 && (64..128).contains(&b);
    let benchmarking = a == 198 && b & 0xfe == 18;
    let ietf = a == 192 && b == 0 && c == 0;
    !(ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_multicast()
        || ip.is_unspecified()
        || a == 0
        || a >= 240
        || cgnat
        || benchmarking
        || ietf)
}

fn public_v6(ip: Ipv6Addr) -> bool {
    let segments = ip.segments();
    let octets = ip.octets();
    let first = segments[0];
    // NAT64's well-known prefix carries the IPv4 address in its last 32 bits (RFC 6052), 6to4
    // in the 32 after `2002` (RFC 3056).
    if segments[..6] == [0x64, 0xff9b, 0, 0, 0, 0] {
        return public_v4(Ipv4Addr::new(
            octets[12], octets[13], octets[14], octets[15],
        ));
    }
    if first == 0x2002 {
        return public_v4(Ipv4Addr::new(octets[2], octets[3], octets[4], octets[5]));
    }
    let local_nat64 = segments[..3] == [0x64, 0xff9b, 1];
    let unique_local = first & 0xfe00 == 0xfc00;
    let link_local = first & 0xffc0 == 0xfe80;
    let site_local = first & 0xffc0 == 0xfec0;
    !(ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || unique_local
        || link_local
        || site_local
        || local_nat64)
}

/// Drops every address [`public`] refuses from what `inner` (the system's resolver in the app)
/// answers, except the proxy's own (the firm's) and the fake's; none left is
/// [`PrivateAddress`].
#[derive(Debug)]
struct GuardResolver<R = DefaultResolver> {
    inner: R,
    fake: Option<(String, u16)>,
}

impl<R: Resolver> Resolver for GuardResolver<R> {
    fn resolve(
        &self,
        uri: &ureq::http::Uri,
        config: &ureq::config::Config,
        timeout: NextTimeout,
    ) -> Result<ResolvedSocketAddrs, ureq::Error> {
        let found = self.inner.resolve(uri, config, timeout)?;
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
            inner: DefaultResolver::default(),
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
            "198.18.0.1",
            "198.19.255.254",
            "192.0.0.8",
            "240.0.0.1",
            "254.1.2.3",
            "64:ff9b::a00:1",
            "64:ff9b::7f00:1",
            "64:ff9b::a9fe:a9fe",
            "64:ff9b:1::808:808",
            "2002:a00:1::1",
            "2002:7f00:1::",
            "2002:c0a8:101::1",
            "fec0::1",
            "feff::1",
        ] {
            assert!(!public(refused.parse().unwrap()), "{refused}");
        }
        for allowed in [
            "1.1.1.1",
            "100.63.0.1",
            "100.128.0.1",
            "198.17.255.255",
            "198.20.0.1",
            "192.0.1.1",
            "223.255.255.254",
            "2606:4700::1111",
            "64:ff9b::101:101",
            "2002:808:808::1",
        ] {
            assert!(public(allowed.parse().unwrap()), "{allowed}");
        }
    }

    /// A resolver that answers `addrs` for every name.
    #[derive(Debug)]
    struct Answers(Vec<&'static str>);

    impl Resolver for Answers {
        fn resolve(
            &self,
            _uri: &ureq::http::Uri,
            _config: &ureq::config::Config,
            _timeout: NextTimeout,
        ) -> Result<ResolvedSocketAddrs, ureq::Error> {
            let mut found = self.empty();
            for addr in &self.0 {
                found.push(addr.parse().unwrap());
            }
            Ok(found)
        }
    }

    fn resolve(answers: &[&'static str]) -> Result<Vec<std::net::SocketAddr>, ureq::Error> {
        let resolver = GuardResolver {
            inner: Answers(answers.to_vec()),
            fake: None,
        };
        let uri: ureq::http::Uri = "https://tools.example.com/mcp".parse().unwrap();
        let config = Agent::config_builder().build();
        resolver
            .resolve(&uri, &config, NextTimeout::default())
            .map(|found| found.iter().copied().collect())
    }

    /// DNS rebinding: a name that resolves only to private addresses reaches nothing; of a mixed
    /// answer only the public addresses are kept, in order.
    #[test]
    fn a_name_on_private_addresses_reaches_nothing_and_a_mixed_one_only_its_public_ones() {
        for private in [
            &["127.0.0.1:443"][..],
            &["10.0.0.5:443", "[fd00::1]:443", "[64:ff9b::a9fe:a9fe]:443"],
            &["169.254.169.254:443", "[2002:a00:1::1]:443"],
        ] {
            let error = resolve(private).unwrap_err();
            assert!(
                matches!(&error, ureq::Error::Other(inner) if inner.is::<PrivateAddress>()),
                "{private:?}: {error:?}"
            );
        }
        let kept = resolve(&[
            "10.0.0.5:443",
            "1.1.1.1:443",
            "[::1]:443",
            "[2606:4700::1111]:443",
            "192.168.1.1:443",
        ])
        .unwrap();
        assert_eq!(
            kept,
            [
                "1.1.1.1:443".parse().unwrap(),
                "[2606:4700::1111]:443".parse().unwrap()
            ]
        );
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
