from odoo import models, tools
from odoo.exceptions import UserError

from .link_tokens import MARKER_ORIGIN, personalize_body


class MailMail(models.Model):
    _inherit = 'mail.mail'

    def _prepare_outgoing_list(self, mail_server=False, recipients_follower_status=None):
        outgoing = super()._prepare_outgoing_list(
            mail_server=mail_server, recipients_follower_status=recipients_follower_status)
        for values in outgoing:
            body = values.get('body') or ''
            if MARKER_ORIGIN not in body:
                continue
            # Never create a recipient-specific link shared by To/CC recipients.
            recipients = values.get('email_to_normalized') or []
            if len(recipients) != 1 or values.get('email_cc'):
                raise UserError('Send newsletter emails individually (one recipient, no CC). Use Email Marketing for a mailing list.')
            params = self.env['ir.config_parameter'].sudo()
            try:
                values['body'] = personalize_body(
                    body,
                    params.get_param('snabbb_newsletter.origin', ''),
                    params.get_param('snabbb_newsletter.secret', ''),
                    recipients[0],
                    int(params.get_param('snabbb_newsletter.ttl_seconds', '604800')),
                )
            except ValueError as error:
                # Fail the opted-in email instead of sending a broken/open link.
                raise UserError(str(error)) from error
            if MARKER_ORIGIN in values['body']:
                raise UserError('Newsletter placeholder must be a quoted button/link href with a valid campaign.')
            values['body_alternative'] = tools.html2plaintext(values['body'])
        return outgoing
