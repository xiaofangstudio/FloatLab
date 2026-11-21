/**
 * A clean asset dock that replaces Scratch's cramped sprite-info panel.
 * The native selector stays mounted (hidden) so libraries and add buttons
 * keep working; this tray only mirrors it into a readable layout.
 */

const ITEM_CLASS = 'sprite-selector-item_sprite-selector-item';
const SELECTED_CLASS = 'sprite-selector-item_is-selected';

const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
};

const nativeClick = (selector, root = document) => {
    const el = root.querySelector(selector);
    if (el) el.click();
};

const renderRoleCards = (grid) => {
    const items = [...document.querySelectorAll(`[class*="${ITEM_CLASS}"]`)];
    items.forEach((item, index) => {
        const img = item.querySelector('img');
        const nameEl = item.querySelector('[class*="sprite-selector-item_sprite-name"]');
        const card = make('button', 'float-asset-card float-asset-card--role');
        card.type = 'button';
        card.title = nameEl ? nameEl.textContent : '角色';
        if (item.className.includes(SELECTED_CLASS)) card.classList.add('is-selected');
        const thumb = make('span', 'float-asset-card__thumb');
        if (img && img.src) {
            const thumbImg = document.createElement('img');
            thumbImg.src = img.src;
            thumbImg.alt = '';
            thumb.appendChild(thumbImg);
        } else {
            thumb.appendChild(make('span', 'float-asset-card__dot'));
        }
        card.appendChild(thumb);
        card.appendChild(make('span', 'float-asset-card__name', nameEl ? nameEl.textContent : `角色 ${index + 1}`));
        card.addEventListener('click', () => item.click());
        grid.appendChild(card);
    });
};

const renderBackdropCard = (grid) => {
    const label = document.querySelector('[class*="stage-selector_label"]');
    const card = make('button', 'float-asset-card float-asset-card--backdrop');
    card.type = 'button';
    card.title = label ? label.textContent : '背景';
    const thumb = make('span', 'float-asset-card__thumb float-asset-card__thumb--wide');
    const thumbImg = document.createElement('img');
    thumbImg.src = '/blocks-media/floatlab/wallpaper-stage.png';
    thumbImg.alt = '';
    thumbImg.className = 'float-asset-card__canvas';
    thumb.appendChild(thumbImg);
    card.appendChild(thumb);
    card.appendChild(make('span', 'float-asset-card__name', label ? label.textContent : '背景 1'));
    card.addEventListener('click', () => nativeClick('[class*="stage-selector_add-button"]'));
    grid.appendChild(card);
};

const buildTray = (zone) => {
    let tray = zone.querySelector('.float-asset-tray');
    const roleSignature = [...document.querySelectorAll(`[class*="${ITEM_CLASS}"]`)]
        .map(item => {
            const name = item.querySelector('[class*="sprite-selector-item_sprite-name"]');
            return `${name ? name.textContent : ''}:${item.className.includes(SELECTED_CLASS) ? 1 : 0}`;
        })
        .join('|');
    const backdropLabel = document.querySelector('[class*="stage-selector_label"]');
    const backdropCount = document.querySelector('[class*="stage-selector_count"]');
    const signature = `${roleSignature}#${backdropLabel ? backdropLabel.textContent : ''}#${backdropCount ? backdropCount.textContent : ''}`;
    if (tray && tray.dataset.signature === signature) return;
    if (!tray) {
        tray = make('div', 'float-asset-tray');
        tray.innerHTML = `
            <section class="float-asset-col">
                <div class="float-asset-head"><span>角色</span><button type="button" class="float-asset-add" data-add="role">＋</button></div>
                <div class="float-asset-grid" data-grid="roles"></div>
            </section>
            <section class="float-asset-col">
                <div class="float-asset-head"><span>背景</span><button type="button" class="float-asset-add" data-add="backdrop">＋</button></div>
                <div class="float-asset-grid" data-grid="backdrops"></div>
            </section>
        `;
        tray.querySelector('[data-add="role"]').addEventListener('click', () =>
            nativeClick('[class*="sprite-selector_add-button"]'));
        tray.querySelector('[data-add="backdrop"]').addEventListener('click', () =>
            nativeClick('[class*="stage-selector_add-button"]'));
        zone.appendChild(tray);
    }
    tray.dataset.signature = signature;
    const roles = tray.querySelector('[data-grid="roles"]');
    const backdrops = tray.querySelector('[data-grid="backdrops"]');
    roles.textContent = '';
    backdrops.textContent = '';
    renderRoleCards(roles);
    renderBackdropCard(backdrops);
};

export const installAssetTray = () => {
    const zone = document.querySelector('.float-target-zone');
    if (!zone) return;
    const nativePane = zone.querySelector('[class*="target-pane_target-pane"]');
    if (nativePane) nativePane.style.display = 'none';
    buildTray(zone);
};

export const startAssetTray = () => {
    if (typeof window === 'undefined') return null;
    installAssetTray();
    const timer = window.setInterval(installAssetTray, 1200);
    return timer;
};
