//! Where a tool's sign-in sends the lawyer ([`ToolSignInService`]), for the confirm its caller
//! shows before the browser opens: the sign-in page's host, and whether the sign-in service is
//! on another site than the tool. A server the lawyer typed can name any service, even the
//! firm's own, and the token that service gives it then goes to that server: on another site,
//! the confirm warns.
//!
//! Two hosts are on the same site when their registrable domains, by the public suffix list
//! (`psl`), are the same: `mcp.dropbox.com` and `www.dropbox.com` are, `a.example.co.uk` and
//! `b.other.co.uk` are not, nor are two `github.io` sites. An IP address is a site of its own.

use url::{Host, Url};

/// Where a tool's sign-in sends the lawyer ([`PendingToolSignIn::service`]). Hosts are ASCII,
/// as the URL holds them: a name in another script is shown as its `xn--` form.
///
/// [`PendingToolSignIn::service`]: super::PendingToolSignIn::service
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ToolSignInService {
    /// The tool's host: its server URL's.
    pub tool_host: String,
    /// The host of the sign-in page the browser opens (the authorization endpoint's).
    pub service_host: String,
    /// Whether the sign-in page, or the service that names it (its issuer), is on another
    /// registrable domain than the tool.
    pub other_site: bool,
}

/// The service a sign-in of the server at `server` goes to: its issuer `issuer`, its sign-in
/// page `authorize`. An issuer that does not parse counts as another site.
pub(crate) fn service(server: &Url, issuer: &str, authorize: &Url) -> ToolSignInService {
    let tool = site(server);
    let same = |url: &Url| tool.is_some() && site(url) == tool;
    let other_site = !(same(authorize) && Url::parse(issuer).is_ok_and(|issuer| same(&issuer)));
    ToolSignInService {
        tool_host: host(server),
        service_host: host(authorize),
        other_site,
    }
}

/// `url`'s host as text, without a trailing dot, in lowercase.
fn host(url: &Url) -> String {
    url.host_str()
        .unwrap_or_default()
        .trim_end_matches('.')
        .to_ascii_lowercase()
}

/// `url`'s site: its host's registrable domain, the whole name when the list has none for it,
/// or its IP address.
fn site(url: &Url) -> Option<String> {
    match url.host()? {
        Host::Domain(_) => {
            let name = host(url);
            let domain = psl::domain_str(&name).unwrap_or(&name).to_owned();
            Some(domain)
        }
        Host::Ipv4(ip) => Some(ip.to_string()),
        Host::Ipv6(ip) => Some(ip.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn of(server: &str, issuer: &str, authorize: &str) -> ToolSignInService {
        service(
            &Url::parse(server).unwrap(),
            issuer,
            &Url::parse(authorize).unwrap(),
        )
    }

    #[test]
    fn a_service_on_the_tool_s_registrable_domain_is_the_same_site() {
        // The built-in list's Dropbox: its sign-in page is on www, the tool on mcp.
        let dropbox = of(
            "https://mcp.dropbox.com/mcp",
            "https://www.dropbox.com",
            "https://www.dropbox.com/oauth2/authorize",
        );
        assert_eq!(
            dropbox,
            ToolSignInService {
                tool_host: "mcp.dropbox.com".to_owned(),
                service_host: "www.dropbox.com".to_owned(),
                other_site: false,
            }
        );
        assert!(
            !of(
                "https://MCP.Notion.com./mcp",
                "https://mcp.notion.com",
                "https://notion.com/a"
            )
            .other_site
        );
        assert!(
            !of(
                "http://127.0.0.1:4000/mcp",
                "http://127.0.0.1:4000",
                "http://127.0.0.1:4000/a"
            )
            .other_site
        );
    }

    #[test]
    fn a_service_on_another_registrable_domain_is_another_site() {
        let other = of(
            "https://tools.example-chambers.in/mcp",
            "https://login.microsoftonline.com/tenant/v2.0",
            "https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize",
        );
        assert!(other.other_site);
        assert_eq!(other.service_host, "login.microsoftonline.com");
        assert_eq!(other.tool_host, "tools.example-chambers.in");
        // A public suffix of two labels, and a private one, are not one site.
        assert!(
            of(
                "https://a.example.co.uk/",
                "https://b.other.co.uk",
                "https://b.other.co.uk/a"
            )
            .other_site
        );
        assert!(
            of(
                "https://a.github.io/",
                "https://b.github.io",
                "https://b.github.io/a"
            )
            .other_site
        );
        // The page on the tool's site, but the service that names it elsewhere.
        assert!(
            of(
                "https://mcp.example.com/",
                "https://evil.example.net",
                "https://example.com/a"
            )
            .other_site
        );
        assert!(
            of(
                "https://mcp.example.com/",
                "not a url",
                "https://example.com/a"
            )
            .other_site
        );
        assert!(of("https://1.2.3.4/", "https://1.2.3.5", "https://1.2.3.5/a").other_site);
    }
}
