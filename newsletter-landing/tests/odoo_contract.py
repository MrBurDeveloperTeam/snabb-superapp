"""No database or SMTP: exercise token issuance and Odoo 18 outgoing-mail hooks."""
import base64
import importlib.util
import json
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import MagicMock
from urllib.parse import parse_qs, urlsplit
from html import unescape

ROOT = Path(__file__).resolve().parents[1] / 'odoo-addons/snabbb_newsletter_access/models'
SECRET = 'test-only-secret-never-use-in-production-123456'
ORIGIN = 'https://newsletter.example.test'
MARKER = 'https://newsletter.snabbb.invalid/snabbb-newsletter-link?campaign=newsletter-discover'
BODY = f'<p>Hello</p><a href="{MARKER}">Open newsletter</a>'


class MailBase:
    def _prepare_outgoing_list(self, **kwargs):
        return self.outgoing


class RenderBase:
    def _shorten_links(self, html, vals, **kwargs):
        return kwargs


sys.modules['odoo'] = types.SimpleNamespace(
    models=types.SimpleNamespace(Model=MailBase, AbstractModel=RenderBase),
    api=types.SimpleNamespace(model=lambda fn: fn),
    tools=types.SimpleNamespace(html2plaintext=lambda body: 'text:' + body))
sys.modules['odoo.exceptions'] = types.SimpleNamespace(UserError=ValueError)
package = types.ModuleType('newsletter_models')
package.__path__ = [str(ROOT)]
sys.modules[package.__name__] = package


def load(name):
    spec = importlib.util.spec_from_file_location('newsletter_models.' + name, ROOT / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


tokens = load('link_tokens')
Mail = load('mail_mail').MailMail
Render = load('mail_render_mixin').MailRenderMixin


class NewsletterTests(unittest.TestCase):
    def make_mail(self, bodies=None, config=None):
        mail = Mail()
        mail.outgoing = bodies or [dict(body=BODY, email_to_normalized=['reader@example.test'], email_cc=[])]
        mail.env = MagicMock()
        params = {'snabbb_newsletter.origin': ORIGIN, 'snabbb_newsletter.secret': SECRET}
        params.update(config or {})
        mail.env.__getitem__.return_value.sudo.return_value.get_param.side_effect = lambda key, default='': params.get(key, default)
        return mail

    def test_unique_signed_links_and_no_plain_email(self):
        first = tokens.issue_link(ORIGIN, SECRET, 'newsletter-discover', 'reader@example.test', now=1000)
        second = tokens.issue_link(ORIGIN, SECRET, 'newsletter-discover', 'reader@example.test', now=1000)
        self.assertNotEqual(first, second)
        payload = parse_qs(urlsplit(first).query)['token'][0].split('.')[0]
        claims = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
        self.assertNotIn('reader@example.test', json.dumps(claims))
        self.assertEqual(claims['exp'], 605800)

    def test_outgoing_html_and_plaintext_use_same_signed_link(self):
        values = self.make_mail()._prepare_outgoing_list()[0]
        self.assertNotIn(MARKER, values['body'])
        self.assertIn(ORIGIN + '/newsletter?token=', values['body'])
        self.assertEqual(values['body_alternative'], 'text:' + values['body'])

    def test_each_recipient_gets_a_different_link(self):
        values = self.make_mail([dict(body=BODY, email_to_normalized=[email], email_cc=[])
                                 for email in ['one@example.test', 'two@example.test']])._prepare_outgoing_list()
        self.assertNotEqual(values[0]['body'], values[1]['body'])

    def test_unrelated_email_does_not_require_configuration(self):
        mail = self.make_mail([dict(body='<p>Regular email</p>')])
        self.assertEqual(mail._prepare_outgoing_list()[0]['body'], '<p>Regular email</p>')
        mail.env.__getitem__.assert_not_called()

    def test_missing_config_and_multi_recipient_mail_fail_closed(self):
        for config in [{'snabbb_newsletter.secret': ''}, {'snabbb_newsletter.origin': 'http://insecure.test'},
                       {'snabbb_newsletter.ttl_seconds': '999999999'}, {'snabbb_newsletter.ttl_seconds': 'bad'}]:
            with self.assertRaises(ValueError):
                self.make_mail(config=config)._prepare_outgoing_list()
        for to, cc in [([], []), (['one@test', 'two@test'], []), (['one@test'], ['two@test'])]:
            with self.assertRaises(ValueError):
                self.make_mail([dict(body=BODY, email_to_normalized=to, email_cc=cc)])._prepare_outgoing_list()

    def test_malformed_marker_fails_instead_of_sending_broken_newsletter(self):
        for body in [BODY.replace('newsletter-discover', ''), BODY.replace('campaign=', 'missing='), MARKER]:
            with self.assertRaises(ValueError):
                self.make_mail([dict(body=body, email_to_normalized=['one@test'], email_cc=[])])._prepare_outgoing_list()

    def test_repeated_buttons_share_link_and_other_links_remain(self):
        body = BODY + BODY + '<a href="https://example.test/unsubscribe">Unsubscribe</a>'
        result = tokens.personalize_body(body, ORIGIN, SECRET, 'reader@test', 3600)
        urls = [unescape(match.group(3)) for match in tokens.HREF.finditer(result)]
        self.assertEqual(urls[0], urls[1])
        self.assertEqual(urls[2], 'https://example.test/unsubscribe')

    def test_tracking_preserves_placeholder_and_existing_blacklist(self):
        existing = ['/unsubscribe_from_list']
        result = Render()._shorten_links(BODY, {}, blacklist=existing)
        self.assertIn(tokens.MARKER_PATH, result['blacklist'])
        self.assertEqual(existing, ['/unsubscribe_from_list'])
        self.assertIn(existing[0], result['blacklist'])


if __name__ == '__main__':
    unittest.main()
