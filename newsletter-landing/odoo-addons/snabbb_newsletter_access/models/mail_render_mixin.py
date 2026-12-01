from odoo import api, models

from .link_tokens import MARKER_PATH


class MailRenderMixin(models.AbstractModel):
    _inherit = 'mail.render.mixin'

    @api.model
    def _shorten_links(self, html, link_tracker_vals, blacklist=None, base_url=None):
        # Keep the placeholder intact until final per-recipient SMTP preparation.
        # All other Odoo tracking/unsubscribe links retain their normal behavior.
        return super()._shorten_links(
            html, link_tracker_vals,
            blacklist=[*(blacklist or []), MARKER_PATH], base_url=base_url)
