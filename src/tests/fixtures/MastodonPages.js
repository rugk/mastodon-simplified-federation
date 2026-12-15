/**
 * Stripped-down markup of logged-out Mastodon pages, keeping only what the
 * content script looks at (classes, data-id, links).
 *
 * Mastodon 5: based on mastodon.social (v5.0.2), simplified by hand.
 * Mastodon 4: built from the v4.7.9 source (components/status.jsx,
 * components/status_action_bar, features/status), as no 4.x instance was
 * at hand. The account header there is already the one of Mastodon 5, which
 * came with 4.6; the older ones are built from the 4.3.0 and 4.5.0 source.
 *
 * @module tests/fixtures/MastodonPages
 */

/**
 * Returns the main element of the Mastodon UI with the given content.
 *
 * @param {string} content
 * @returns {string}
 */
export function ui(content) {
    return `<div class="ui">${content}</div>`;
}

/**
 * Wraps the content of the UI into a Mastodon page.
 *
 * With null as content, the page is as before the Mastodon UI is rendered:
 * the #mastodon element is still empty.
 *
 * @param {string|null} content
 * @param {boolean} [loggedIn=false]
 * @returns {string}
 */
export function page(content, loggedIn = false) {
    const initialState = JSON.stringify({
        meta: {
            "access_token": loggedIn ? "fake-token" : null,
            domain: "mastodon.example",
        }
    });

    return `
        <script id="initial-state" type="application/json">${initialState}</script>
        <div id="mastodon">${content === null ? "" : ui(content)}</div>
    `;
}

/**
 * Mastodon 5 action bar: reply, boost, favourite, share, bookmark, more.
 *
 * @returns {string}
 */
function actions5() {
    return `
        <footer>
            <div class="_comp_status__actions">
                <button class="_comp_button__base _comp_button__sm _comp_button__neutral _comp_button__ghost _comp_button__clipPadding" type="button"><span class="_comp_button__label"><span class="animated-number"><span>1</span></span></span></button>
                <span></span>
                <button class="_comp_button__toggle _comp_button__base _comp_button__sm _comp_button__neutral _comp_button__ghost" aria-pressed="false" type="button"><span class="_comp_button__label"><span class="animated-number"><span>2</span></span></span></button>
                <span></span>
                <button class="_comp_status__actionsButtonGap _comp_button__toggle _comp_button__base _comp_button__sm _comp_button__neutral _comp_button__ghost" aria-pressed="false" type="button"><span class="_comp_button__label"><span class="animated-number"><span>3</span></span></span></button>
                <span></span>
                <button class="_comp_button__iconOnly _comp_button__base _comp_button__sm _comp_button__neutral _comp_button__ghost" type="button"><span class="sr-only">Copy link</span></button>
                <button class="_comp_button__toggle _comp_button__iconOnly _comp_button__base _comp_button__sm _comp_button__neutral _comp_button__ghost" aria-pressed="false" type="button"><span class="sr-only">Bookmark</span></button>
                <button class="_comp_button__iconOnly _comp_button__base _comp_button__sm _comp_button__neutral _comp_button__ghost" type="button"><span class="sr-only">More</span></button>
            </div>
        </footer>
    `;
}

/**
 * Mastodon 5 status.
 *
 * @param {Object} options
 * @param {string} options.id data-id of the status (the boost ID for a boost)
 * @param {string} options.permalink href of the date link
 * @param {string} [options.variant="Feed"] "Feed" or "Page"
 * @param {boolean} [options.boost=false]
 * @returns {string}
 */
function status5({id, permalink, variant = "Feed", boost = false}) {
    const prepend = boost ? `
        <div class="_comp_status_prepend__root">
            <span class="_comp_status_prepend__contents">
                <a class="_comp_status_prepend__account" href="/@alice"><bdi><span>Alice</span></bdi></a>
            </span>
        </div>
    ` : "";

    return `
        <article class="_comp_status__root _comp_status__variant${variant} focusable" data-id="${id}">
            ${prepend}
            <header class="_comp_status_header__root">
                <div class="_comp_status_header__accountWrapper">
                    <p class="_comp_status_header__name">
                        <a class="_comp_status_header__nameLink" href="${permalink.split("/").slice(0, 2).join("/")}"><span class="display-name"></span></a>
                        <span></span>
                        <a class="_comp_status_header__date" href="${permalink}"><time>1h</time></a>
                    </p>
                </div>
            </header>
            <div class="_comp_status__mainWrapper">
                <div class="_comp_status__contentWrapper"><p>Hello, world!</p></div>
                ${actions5()}
            </div>
        </article>
    `;
}

/**
 * Mastodon 4 action bar: reply, boost, favourite, bookmark, more.
 *
 * The bookmark button is disabled when logged out.
 *
 * @param {string} wrapperClass class of the element around each button
 * @param {string} [buttonClass=""] additional class of the buttons
 * @returns {string}
 */
function actionButtons4(wrapperClass, buttonClass = "") {
    return [
        ["Reply", "", ""],
        ["Boost", "", ""],
        ["Favorite", "star-icon ", ""],
        ["Bookmark", "bookmark-icon ", " disabled"],
        ["More", "", ""],
    ].map(([title, extraClass, disabled]) => `
        <div class="${wrapperClass}">
            <button type="button" title="${title}" class="${buttonClass}${extraClass}icon-button"${disabled}><svg class="icon"></svg></button>
        </div>
    `).join("");
}

/**
 * Mastodon 4 status, as shown in timelines and threads.
 *
 * @param {string} id
 * @param {string} [visibility="public"]
 * @returns {string}
 */
function status4(id, visibility = "public") {
    return `
        <div class="status__wrapper status__wrapper-${visibility} focusable" tabindex="0">
            <div class="status status-${visibility}" data-id="${id}">
                <div class="status__info">
                    <a href="/@alice/${id}" class="status__relative-time"><time>1h</time></a>
                </div>
                <div class="status__content"><p>Hello, world!</p></div>
                <div class="status__action-bar">
                    ${actionButtons4("status__action-bar__button-wrapper", "status__action-bar__button ")}
                </div>
            </div>
        </div>
    `;
}

export const MASTODON_5 = Object.freeze({
    // /@alice: a toot and a boost of a remote toot
    accountTimeline: `
        <div class="item-list _feat_account_timeline__statusWrapper" role="feed">
            <article data-id="110000000000000001">
                ${status5({id: "110000000000000001", permalink: "/@alice/110000000000000001"})}
            </article>
            <article data-id="110000000000000009">
                ${status5({id: "110000000000000009", permalink: "/@bob@remote.example/110000000000000002", boost: true})}
            </article>
        </div>
    `,

    // /@alice/110000000000000001
    status: `
        <div class="item-list _feat_status__mainStatus">
            ${status5({id: "110000000000000001", permalink: "/@alice/110000000000000001", variant: "Page"})}
        </div>
    `,
});

// a toot loaded into the timeline later, e.g. when scrolling down
export const MASTODON_5_LATER_TOOT = `
    <article data-id="110000000000000005">
        ${status5({id: "110000000000000005", permalink: "/@alice/110000000000000005"})}
    </article>
`;

export const MASTODON_4 = Object.freeze({
    // /@alice: a public and an unlisted toot
    accountTimeline: `
        <div class="item-list" role="feed">
            <article data-id="110000000000000001" aria-posinset="1" aria-setsize="2">
                ${status4("110000000000000001")}
            </article>
            <article data-id="110000000000000003" aria-posinset="2" aria-setsize="2">
                ${status4("110000000000000003", "unlisted")}
            </article>
        </div>
    `,

    // /@alice/110000000000000001, with a reply below it
    status: `
        <div class="item-list scrollable scrollable--flex">
            <div class="focusable detailed-status__wrapper detailed-status__wrapper-public" tabindex="0">
                <div class="detailed-status">
                    <div class="status__content"><p>Hello, world!</p></div>
                    <div class="detailed-status__meta">
                        <a class="detailed-status__datetime" href="/@alice/110000000000000001"><time>1h</time></a>
                    </div>
                </div>
                <div class="detailed-status__action-bar">
                    ${actionButtons4("detailed-status__button")}
                </div>
            </div>
            ${status4("110000000000000004")}
        </div>
    `,
});

// /@alice: the account header of Mastodon 4.3 and 4.4 (logged out, without
// navigator.share): copy link, menu, then Follow
export const PROFILE_4_3 = `
    <div class="account__header">
        <div class="account__header__bar">
            <div class="account__header__tabs">
                <a class="avatar" href="/@alice"></a>
                <div class="account__header__tabs__buttons">
                    <button type="button" title="Copy link to profile" class="icon-button optional copyable"><svg class="icon"></svg></button>
                    <button type="button" title="Menu" class="icon-button"><svg class="icon"></svg></button>
                    <button type="button" class="button">Follow</button>
                </div>
            </div>
        </div>
    </div>
`;

// /@alice: the account header of Mastodon 4.5, with the Follow button in both
// the desktop and the mobile layout
export const PROFILE_4_5 = `
    <div class="account__header">
        <div class="account__header__bar">
            <div class="account__header__tabs">
                <a class="avatar" href="/@alice"></a>
                <div class="account__header__buttons account__header__buttons--desktop">
                    <button type="button" class="button account__header__follow-button">Follow</button>
                    <button type="button" title="Copy link to profile" class="icon-button optional copyable"><svg class="icon"></svg></button>
                    <button type="button" title="Menu" class="icon-button"><svg class="icon"></svg></button>
                </div>
            </div>
            <div class="account__header__buttons account__header__buttons--mobile">
                <button type="button" class="button account__header__follow-button">Follow</button>
                <button type="button" title="Menu" class="icon-button"><svg class="icon"></svg></button>
            </div>
        </div>
    </div>
`;

// /@alice: the account header (Mastodon 4.6 and later), with the Follow button
// in both the desktop and the mobile layout
export const PROFILE = `
    <div class="_comp_account_header__barWrapper">
        <div class="_comp_account_header__displayNameWrapper">
            <div class="_comp_account_header__buttonsDesktop">
                <button type="button" class="_comp_account_header__followButton _comp_button__base _comp_button__sm _comp_button__accent _comp_button__solid">Follow</button>
            </div>
        </div>
    </div>
    <div class="_comp_account_header__buttonsMobile">
        <button type="button" class="_comp_account_header__followButton _comp_button__base _comp_button__sm _comp_button__accent _comp_button__solid">Follow</button>
    </div>
`;
