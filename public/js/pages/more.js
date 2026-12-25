// Every page of the app in named groups, with a search box on top.
import { PAGES, canOpen, go, html, icon, pagesNow, store, ui, t } from '../core.js';

const place = (p) => ui.place({ href: p.path, name: p.name, picture: p.picture });
const recent = () => { try { return (JSON.parse(store.get('recent')) || []).map((k) => PAGES.find((p) => p.key === k)).filter((p) => p && canOpen(p)).slice(0, 4); } catch { return []; } };

export default {
  title: t('All'),
  render() {
    const pages = pagesNow().filter((p) => p.group), groups = [...new Set(pages.map((p) => p.group))], used = recent();
    return html`${ui.head({ title: t('All'), sub: t('Every page of your plan'), action: { icon: 'settings', label: t('Settings'), act: 'settings', any: true } })}<main>
      <a class="searchbox" href="/search">${icon('search', 22)}<span>${t('Search guests, tasks, shops')}</span></a>
      ${used.length > 1 && html`<section><h2>${t('Used lately')}</h2><div class="places">${used.map(place)}</div></section>`}
      ${groups.map((g) => html`<section><h2>${t(g)}</h2><div class="places">${pages.filter((p) => p.group === g).map(place)}</div></section>`)}
      <p class="center"><a class="head-act" href="/privacy">${t('Privacy')}</a> &nbsp; &nbsp; <a class="head-act" href="/terms">${t('Terms')}</a></p></main>`;
  },
  actions: { settings: () => go('/settings') },
};
