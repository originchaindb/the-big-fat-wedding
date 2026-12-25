// Report something that another person wrote, added or did. It goes to whoever runs this copy of the app, not to that person.
//   report(kind, id)   kind: comment, photo, sound, guestphoto or person
import { ApiError, S, api, html, sheet, toast } from './core.js';
import { t } from './i18n.js';

const REASONS = [['rude', t('It is rude or hurtful')], ['private', t('It shows something private')], ['unsafe', t('It is harmful or against the law')], ['other', t('Something else')]];
export function report(kind, id) {
  const s = sheet({ title: t('What is wrong?'), body: html`<form><fieldset class="field"><legend class="sr">${t('What is wrong?')}</legend>${REASONS.map(([k, n], i) => html`<label class="check"><input type="radio" name="reason" value="${k}" ${!i && html`checked`}><span>${n}</span></label>`)}</fieldset>
    <p class="small muted" style="margin:12px 0 20px">${t('It goes to whoever runs this app. We do not tell the other person. The admin of your plan can delete things and remove people at any time.')}</p><button class="btn wide" type="submit">${t('Send report')}</button></form>` });
  s.root.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const b = e.target.querySelector('button'); if (b.disabled) return; b.disabled = true;
    try { await api('POST', `/weddings/${S.wid}/reports`, { kind, id, reason: new FormData(e.target).get('reason') }); s.close(); toast(t('Thank you. We will look at it.')); } catch (x) { b.disabled = false; toast(x instanceof ApiError ? x.message : t('That did not work. Please try again.')); }
  });
}
