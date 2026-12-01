from odoo.tests import TransactionCase, tagged
from odoo.exceptions import UserError


@tagged('post_install', '-at_install')
class NewsletterAccessCase(TransactionCase):
    """Run in an Odoo test database; no SMTP/network requests are made."""

    def setUp(self):
        super().setUp()
        params = self.env['ir.config_parameter'].sudo()
        params.set_param('snabbb_newsletter.origin', 'https://newsletter.example.test')
        params.set_param('snabbb_newsletter.secret', 'test-only-secret-never-use-in-production-123456')
        params.set_param('snabbb_newsletter.ttl_seconds', '604800')
        self.marker = 'https://newsletter.snabbb.invalid/snabbb-newsletter-link?campaign=newsletter-discover'

    def test_outgoing_mail_is_personalized_without_sending(self):
        mail = self.env['mail.mail'].create({
            'subject': 'Newsletter test', 'email_from': 'sender@example.test',
            'email_to': 'reader@example.test',
            'body_html': '<p><a href="%s">Open newsletter</a></p>' % self.marker,
        })
        outgoing = mail._prepare_outgoing_list()
        self.assertEqual(len(outgoing), 1)
        self.assertNotIn('newsletter.snabbb.invalid', outgoing[0]['body'])
        self.assertIn('https://newsletter.example.test/newsletter?token=', outgoing[0]['body'])
        self.assertIn('https://newsletter.example.test/newsletter?token=', outgoing[0]['body_alternative'])
        self.assertEqual(mail.state, 'outgoing')

    def test_real_link_shortener_preserves_placeholder(self):
        body = '<p><a href="%s">Open newsletter</a></p>' % self.marker
        rendered = self.env['mail.render.mixin']._shorten_links(body, {})
        self.assertIn(self.marker, rendered)

    def test_missing_secret_blocks_opted_in_message(self):
        self.env['ir.config_parameter'].sudo().set_param('snabbb_newsletter.secret', '')
        mail = self.env['mail.mail'].create({
            'subject': 'Newsletter test', 'email_from': 'sender@example.test',
            'email_to': 'reader@example.test',
            'body_html': '<p><a href="%s">Open newsletter</a></p>' % self.marker,
        })
        with self.assertRaises(UserError):
            mail._prepare_outgoing_list()
