import { toAppAddress } from './address.js'

// `activeTab` gives access to one tab, and only after the button is pressed.
chrome.action.onClicked.addListener(async (tab) => {
  const address = tab.url && toAppAddress(tab.url)
  if (address) {
    // The browser asks before it opens OpenNiche, and OpenNiche asks before it saves.
    await chrome.tabs.update(tab.id, { url: address })
  } else {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '?' })
    await chrome.action.setTitle({
      tabId: tab.id,
      title: 'Open a YouTube video or channel first',
    })
  }
})
