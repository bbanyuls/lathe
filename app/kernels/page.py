"""Read one public HTTPS page without cookies, redirects or scripts."""
import http.client
import ipaddress
import socket
import ssl
import sys
from html.parser import HTMLParser
from urllib.parse import urlsplit


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = None
        self.body = []
        self.article = []
        self.inside = False

    def handle_starttag(self, tag, attrs):
        if self.skip:
            return
        if tag in {"script", "style", "svg", "nav", "footer", "noscript", "template"}:
            self.skip = tag
        elif tag == "article":
            self.inside = True

    def handle_endtag(self, tag):
        if tag == self.skip:
            self.skip = None
        if tag == "article":
            self.inside = False

    def handle_data(self, data):
        if not self.skip and data.strip():
            self.body.append(data.strip())
            if self.inside:
                self.article.append(data.strip())


def read(url):
    u = urlsplit(url)
    if u.scheme != "https" or not u.hostname or u.username is not None or u.port not in (443, None):
        raise ValueError("Only public HTTPS links are supported")
    # Connect to the checked address, keeping the hostname for TLS and the Host header.
    addresses = socket.getaddrinfo(u.hostname, 443, type=socket.SOCK_STREAM)
    ip = ipaddress.ip_address(addresses[0][4][0])
    if not ip.is_global or ip.is_multicast:
        raise ValueError("Not a public address")
    conn = http.client.HTTPSConnection(u.hostname, timeout=8)
    try:
        with socket.create_connection((str(ip), 443), timeout=8) as sock:
            conn.sock = ssl.create_default_context().wrap_socket(sock, server_hostname=u.hostname)
            conn.request("GET", (u.path or "/") + ("?" + u.query if u.query else ""), headers={"User-Agent": "Lathe/1.0"})
            response = conn.getresponse()
            if response.status != 200:
                raise ValueError(f"Page returned HTTP {response.status}")
            kind = response.headers.get_content_type()
            if kind not in ("text/plain", "text/html"):
                raise ValueError("The link is not a text or HTML page")
            data = response.read(2_000_001)
            if len(data) > 2_000_000:
                raise ValueError("Page exceeds 2 MB")
            text = data.decode(response.headers.get_content_charset() or "utf-8", errors="replace")
            if kind == "text/html":
                parser = Text()
                parser.feed(text)
                text = " ".join(parser.article or parser.body)
            if not text.strip():
                raise ValueError("No readable page text")
            return text[:40000] + (" [truncated]" if len(text) > 40000 else "")
    finally:
        conn.close()


if __name__ == "__main__":
    try:
        print(read(sys.stdin.read()))
    except (OSError, ValueError, LookupError, http.client.HTTPException) as error:
        sys.exit(str(error))
