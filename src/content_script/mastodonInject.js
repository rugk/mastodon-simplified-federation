"use strict";

/**
 * Asks the background script to handle the remote interaction for the given path.
 *
 * The paths (/interact/<id>, /users/<name>/remote_follow) are the ones AutoRemoteFollow
 * intercepts. They are not opened in a tab, as they do not exist on Mastodon >= 4.
 *
 * @param {string} path
 * @returns {void}
 */
function triggerRemoteInteraction(path) {
    browser.runtime.sendMessage({
        type: "triggerRemoteInteraction",
        url: new URL(path, window.location.href).href
    }).catch(console.error);
}

/**
 * Replacement onClick handler for Follow button.
 * 
 * @param {Event} event 
 * @returns {void}
 */
function onClickFollow(event) {
    event.stopPropagation();
    event.preventDefault();
    const username = window.location.pathname.split("/").find(pathPart => pathPart.startsWith('@'));
    triggerRemoteInteraction(`/users/${username}/remote_follow`);
}

/**
 * Returns the (local) ID of the toot the clicked element belongs to.
 *
 * @param {HTMLElement} target
 * @returns {string}
 */
function getTootId(target) {
    // Mastodon < 5
    const legacyStatus = target.closest(".status.status-public[data-id], .status.status-unlisted[data-id]");
    if (legacyStatus !== null) {
        const rawId = legacyStatus.getAttribute("data-id");
        return rawId.slice(0, 2) === "f-" ? rawId.slice(2) : rawId;
    }

    // Mastodon >= 5: data-id is the ID of the boost for boosted toots, so
    // prefer the permalink, which always points to the original toot
    const status = target.closest("._comp_status__root[data-id]");
    if (status !== null) {
        const permalink = status.querySelector("a._comp_status_header__date[href]");
        if (permalink !== null) {
            const permalinkUrl = new URL(permalink.getAttribute("href"), window.location.href);
            if (permalinkUrl.origin === window.location.origin) {
                return permalinkUrl.pathname.split("/").slice(-1)[0];
            }
        }
        return status.getAttribute("data-id");
    }

    return window.location.pathname.split("/").slice(-1)[0];
}

/**
 * Replacement onClick handler for interaction buttons.
 * 
 * @param {Event} event
 * @returns {void}
 */
function onClickInteract(event) {
    event.stopPropagation();
    event.preventDefault();
    const tootId = getTootId(event.target);
    triggerRemoteInteraction(`/interact/${tootId}`);
}

/**
 * Wait for element to appear.
 * 
 * @param {string} selector
 * @param {boolean} [multiple=false]
 * @param {number} [timeoutDuration=200000]
 * @see {@link https://github.com/storybookjs/test-runner/blob/6d41927154e8dd1e4c9e7493122e24e2739a7a0f/src/setup-page.ts#L134}
 *  from which this was adapted
 * @returns {Promise}
 */
function waitForElement(selector, multiple = false, timeoutDuration = 200000) {
    return new Promise((resolve, reject) => {
        const getElement = () => (
            multiple
                ? document.querySelectorAll(selector)
                : document.querySelector(selector)
        );
        const isElementFound = (el) => (!multiple && el) || (multiple && el.length > 0);

        const timeout = window.setTimeout(() => {
            reject(new Error("waitForElement timed out"));
            observer.disconnect();
        }, timeoutDuration);

        const element = getElement();
        if (isElementFound(element)) {
            window.clearTimeout(timeout);
            return resolve(element);
        }

        const observer = new MutationObserver(() => {
            const element = getElement();
            if (isElementFound(element)) {
                window.clearTimeout(timeout);
                resolve(element);
                observer.disconnect();
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        return null;
    });
}

/**
 * Checks whether the user has logged into the instance.
 * 
 * @returns {boolean}
 */
async function isLoggedIn() {
    try {
        const initialState = await waitForElement("#initial-state", false);
        return JSON.parse(initialState.textContent).meta.access_token != null;
    } catch(error) {
        // cannot fetch login status
        return false;
    }
}

/**
 * Inject replacement onClick handler for Follow button.
 * 
 * @returns {void}
 */
async function injectFollowButton() {
    // Mastodon < 4.6: the Follow button is the only "button" (the others are
    // icon buttons), but not the first one since 4.3
    const LEGACY_FOLLOW_SELECTOR = "#mastodon .account__header__tabs__buttons button.button"; // Mastodon < 4.5
    const LEGACY_FOLLOW_SELECTOR_4_5 = "#mastodon .account__header__buttons button.button"; // Mastodon 4.5 (desktop and mobile layout)
    const FOLLOW_SELECTOR = "#mastodon button._comp_account_header__followButton"; // Mastodon >= 4.6 (desktop and mobile layout)
    try {
        const followButtons = await waitForElement([
            LEGACY_FOLLOW_SELECTOR,
            LEGACY_FOLLOW_SELECTOR_4_5,
            FOLLOW_SELECTOR,
        ].join(","), true);
        followButtons.forEach((followButton) => {
            followButton.addEventListener("click", onClickFollow);
        });
    } catch (error) {
        // Follow button failed to appear
    }
}

/**
 * Inject replacement onClick handler for Interaction buttons.
 * 
 * @returns {void}
 */
async function injectInteractionButtons() {
    const INJECTED_REPLY_CLASS = "mastodon-simplified-federation-injected-interaction";
    const TIMELINE_SELECTOR = "#mastodon .item-list[role='feed'] article[data-id] .status__action-bar button"; // timeline / user profile
    const STATUS_NO_REPLIES_SELECTOR = "#mastodon .detailed-status__wrapper .detailed-status__action-bar button"; // status with no replies
    const STATUS_WITH_REPLIES_SELECTOR = "#mastodon .status__wrapper .status__action-bar button"; // status with replies
    // Mastodon >= 5: reply, boost/quote, favourite and bookmark (toggles), but
    // not share and "more", which also work without being logged in
    const ACTIONS_SELECTOR = "#mastodon ._comp_status__actions button:not(._comp_button__iconOnly)";
    const ACTIONS_TOGGLE_SELECTOR = "#mastodon ._comp_status__actions button[aria-pressed]";
    try {
        const replyButtons = await waitForElement([
            TIMELINE_SELECTOR,
            STATUS_NO_REPLIES_SELECTOR,
            STATUS_WITH_REPLIES_SELECTOR,
            ACTIONS_SELECTOR,
            ACTIONS_TOGGLE_SELECTOR,
        ].join(","), true,);
        replyButtons.forEach((button) => {
            try {
                if (!button.classList.contains(INJECTED_REPLY_CLASS)) {
                    button.addEventListener("click", onClickInteract);
                    button.classList.add(INJECTED_REPLY_CLASS);
                }
            } catch (error) {
                // Failed to inject interaction buttons
            }
        });
    } catch (error) {
        // Interaction buttons failed to appear
    }


}

/**
 * Initialise injection for all remote Mastodon buttons.
 * 
 * @returns {void}
 */
function initInjections() {
    isLoggedIn().then((isLoggedIn) => {
        if (isLoggedIn) {
            return;
        }
        injectFollowButton().catch(console.error);
        injectInteractionButtons().catch(console.error);
    });
}

/**
 * Initialise script and re-run if there are changes.
 * 
 * @returns {void}
 */
async function init() {
    if (typeof MASTODON_INJECTED_CLASS === "undefined"){
        globalThis.MASTODON_INJECTED_CLASS = true;
    } else {
        // init has already run
        return;
    }

    initInjections();

    const observer = new MutationObserver(() => {
        initInjections();
    });

    try {
        // monitor only the main column in the Mastodon UI
        const mainColumn = await waitForElement(
            "#mastodon .ui",
            false,
        );
        observer.observe(mainColumn, {
            childList: true,
            subtree: true,
        });
    } catch(error) {
        // is not a mastodon website, do nothing
    }
}

init().catch(console.error);
