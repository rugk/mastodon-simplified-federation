/**
 * Module, that actually redirects to your own Mastodon instance.
 *
 * @module MastodonRedirects
 */

import * as AddonSettings from "/common/modules/AddonSettings/AddonSettings.js";
import * as Mastodon from "/common/modules/Mastodon.js";

import * as NetworkTools from "/common/modules/NetworkTools.js";

let loadReplace = () => true; // default
let tabToModify = () => null; // default

/**
 * Returns a value for the function passed to setTabToModify(), to open the
 * redirect in a new tab next to the given one instead of modifying a tab.
 *
 * @public
 * @param {int} openerTabId
 * @returns {Object}
 */
export function newTabNextTo(openerTabId) {
    return {openerTabId};
}

/**
 * Add function to return which tab should be redirected.
 *
 * By default, it's the currently loaded tab (null). The function may also
 * return the result of newTabNextTo() to open a new tab.
 *
 * @public
 * @param {function} doModifyWhichTab
 * @returns {void}
 */
export function setTabToModify(doModifyWhichTab) {
    tabToModify = doModifyWhichTab;
}

/**
 * Enable or disable replacing of the current website when redirecting.
 *
 * @public
 * @param {function} doLoadReplace
 * @returns {void}
 */
export function enableLoadReplace(doLoadReplace) {
    loadReplace = doLoadReplace;
}

/**
 * Opens the URL in the tab to modify, or in a new tab (see newTabNextTo()).
 *
 * @private
 * @param {string} url
 * @param {int|null|Object} tabTarget the result of the tabToModify function
 * @param {boolean} loadReplaceTab
 * @returns {Promise} int|null, ID of the tab the URL is loaded in
 */
async function openUrl(url, tabTarget, loadReplaceTab) {
    if (tabTarget !== null && typeof tabTarget === "object") {
        const newTab = await browser.tabs.create({
            url,
            openerTabId: tabTarget.openerTabId
        });
        return newTab.id;
    }

    const tab = await NetworkTools.redirectToWebsite(url, tabTarget, loadReplaceTab);
    return tab ? tab.id : tabTarget;
}

/**
 * Redirects to a API endpoint of Mastodon for remote following.
 *
 * @private
 * @param {string} uri a Mastodon handle (user account) to follow or toot URL
 * @returns {Promise}
 */
async function triggerRemoteAction(uri) {
    // get and assemble Mastodon object
    const ownMastodon = await AddonSettings.get("ownMastodon");

    // wait for promises of dependencies to finish
    const tabTarget = await tabToModify();
    const loadReplaceTab = await loadReplace(tabTarget);

    // skip the subscribe/interact API if it is not needed, because it is your
    // own server
    if (uri.startsWith(`https://${ownMastodon.server}`)) {
        // just redirect to given input URL, if it is one the same server
        return openUrl(uri, tabTarget, loadReplaceTab);
    }

    const mastodonApiUrl = await Mastodon.getSubscribeApiUrl(ownMastodon, uri);
    // only known once the URL is opened, as a new tab gets its ID then
    let redirectedTabId = null;

    // observe triggered request, so we can make sure it worked
    NetworkTools.waitForWebRequest(mastodonApiUrl).then(async (requestDetails) => {
        // if everything is okay, we are fine with that
        // Note even when a redirect is issued, we may want to clean cache and potentially redirect again
        if (requestDetails.statusCode === 200) {
            return;
        }

        // error happened, let's try redirect again without cache
        // (the API endpoint could have been changed)
        const mastodonApiUrl = await Mastodon.getSubscribeApiUrl(ownMastodon, uri, true);

        // only if this retry fails, throw error
        NetworkTools.waitForWebRequest(mastodonApiUrl).then((requestDetails) => {
            // if everything is okay, we are fine with that
            const firstDigit = requestDetails.statusCode.toString()[0];
            if (firstDigit !== "2" && firstDigit !== "3") { // 200/300 return code
                console.error(`Could not successful redirect to ${mastodonApiUrl}`, requestDetails);
                throw new Error(`Redirecting to "${mastodonApiUrl}" failed with error code ${requestDetails.statusCode}.`);
            }
        });

        // redirect and always replace site, as before an invalid site has been loaded
        // (we never need to preserve an invalid site)
        NetworkTools.redirectToWebsite(mastodonApiUrl, redirectedTabId, true);
    });

    // finally redirect
    redirectedTabId = await openUrl(mastodonApiUrl, tabTarget, loadReplaceTab);
    return redirectedTabId;
}

/**
 * Redirects to your toot interaction site.
 *
 * @private
 * @param {string} tootUrl the URL to redirect too
 * @returns {Promise}
 */
export function redirectToot(tootUrl) {
    return triggerRemoteAction(tootUrl);
}

/**
 * Checks what type of interaction the current URL denotes.
 *
 * @param {string} remoteUser
 * @param {string} remoteServer
 * @returns {Promise}
 */
export function redirectFollow(remoteUser, remoteServer) {
    if (!remoteUser) {
        throw new Error("Could not get remote from for Mastodon page.");
    }

    return triggerRemoteAction(`${remoteUser}@${remoteServer}`);
}
