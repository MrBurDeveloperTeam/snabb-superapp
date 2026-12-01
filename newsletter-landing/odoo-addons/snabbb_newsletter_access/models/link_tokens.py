"""Pure Python token issuer; shared contract with the Cloudflare Pages gate."""
import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from html import escape, unescape
from urllib.parse import parse_qs, urlencode, urlsplit

MARKER_PATH = '/snabbb-newsletter-link'
MARKER_ORIGIN = 'https://newsletter.snabbb.invalid'
HREF = re.compile(r'''(\bhref\s*=\s*)(["'])(.*?)(\2)''', re.IGNORECASE | re.DOTALL)
CAMPAIGN = re.compile(r'^[A-Za-z0-9_-]{1,80}$')


def _b64(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=').decode('ascii')


def validate_config(origin, secret, ttl):
    parsed = urlsplit(origin)
    if (parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password
            or parsed.path or parsed.query or parsed.fragment or origin != f'https://{parsed.netloc}'):
        raise ValueError('Set snabbb_newsletter.origin to an HTTPS origin without a trailing slash or path.')
    if len(secret.encode('utf-8')) < 32:
        raise ValueError('Set snabbb_newsletter.secret to a random secret of at least 32 bytes.')
    if not 60 <= ttl <= 2592000:
        raise ValueError('snabbb_newsletter.ttl_seconds must be between 60 and 2592000.')


def issue_link(origin, secret, campaign, recipient, ttl=604800, now=None):
    validate_config(origin, secret, ttl)
    if not CAMPAIGN.fullmatch(campaign) or not recipient:
        raise ValueError('A campaign ID and exactly one recipient are required.')
    now = int(time.time()) if now is None else now
    # Pseudonymous recipient reference: no email address is exposed in the URL.
    subject = hmac.new(secret.encode(), ('recipient:' + recipient.lower()).encode(), hashlib.sha256).hexdigest()
    claims = dict(v=1, kind='email', aud=origin, campaign=campaign, sub=subject,
                  iat=now, exp=now + ttl, jti=secrets.token_urlsafe(18))
    payload = _b64(json.dumps(claims, separators=(',', ':')).encode())
    signature = _b64(hmac.new(secret.encode(), payload.encode(), hashlib.sha256).digest())
    return origin + '/newsletter?' + urlencode(dict(token=payload + '.' + signature,
                                          utm_source='newsletter', utm_medium='email', utm_campaign=campaign))


def personalize_body(body, origin, secret, recipient, ttl):
    """Only explicit placeholder hrefs are replaced; unrelated email stays intact."""
    links = {}

    def replace(match):
        target = urlsplit(unescape(match.group(3)))
        if target.scheme != 'https' or target.netloc != 'newsletter.snabbb.invalid' or target.path != MARKER_PATH:
            return match.group(0)
        query = parse_qs(target.query)
        campaigns = query.get('campaign', [])
        if len(campaigns) != 1 or not CAMPAIGN.fullmatch(campaigns[0]):
            raise ValueError('Newsletter link must contain one valid campaign parameter.')
        campaign = campaigns[0]
        if campaign not in links:
            links[campaign] = issue_link(origin, secret, campaign, recipient, ttl)
        return match.group(1) + match.group(2) + escape(links[campaign], quote=True) + match.group(2)

    return HREF.sub(replace, body)
