# How to use OpenNiche

This guide shows every page of the app with pictures. For the short version, read [From nothing to your first script](first-research.md).

The pictures show made-up videos and channels. The grey boxes are where YouTube's pictures appear in the real app.

**Contents**

1. [Start the app](#1-start-the-app)
2. [Set it up](#2-set-it-up)
3. [Find your niche](#3-find-your-niche)
4. [Pick an idea](#4-pick-an-idea)
5. [Make the video](#5-make-the-video)
6. [Come back the next day](#6-come-back-the-next-day)
7. [Look around on YouTube](#7-look-around-on-youtube)
8. [Settings](#8-settings)
9. [What it costs](#9-what-it-costs)
10. [Tips](#10-tips)

## 1. Start the app

**On Windows:** download the file that ends in `-setup.exe` from the [latest release](https://github.com/liaqateagle/OpenNiche/releases/latest), open it and follow the steps. If Windows warns you, read [what to do](problems.md#windows-warns-about-the-installer).

**On macOS and Linux:** build the app on your own computer.

1. Install [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org) 22 or newer, [Rust](https://rustup.rs), and the [Tauri system requirements](https://v2.tauri.app/start/prerequisites/) for your computer.
2. Open a terminal and run:

   ```sh
   git clone https://github.com/liaqateagle/OpenNiche.git
   cd OpenNiche
   npm install
   ```

3. Build the installer. This takes several minutes:

   ```sh
   npm run tauri build
   ```

4. Open the installer in `src-tauri/target/release/bundle`.

You can also start the app without an installer, with `npm run app`.

Only want to look? In the same folder, `npm run demo` opens the app in your browser with made-up data. It needs no Rust and no keys.

## 2. Set it up

The first time, the app asks a few things in four steps.

![The welcome step, with three short steps that explain the app](../images/setup-welcome.png)

**Steps 1 and 2: welcome and privacy.** Read what is stored and what is sent, tick the box and press **Continue**.

**Step 3: connect YouTube.** You need a free key from Google. It takes about 5 minutes. Follow the four steps on the screen, or the [guide with more detail](youtube-key.md). Paste the key and press **Check and save**.

![The YouTube step, with four steps to get a key and a field to paste it](../images/setup-youtube.png)

**Step 4: choose an AI.** The AI finds niches and ideas for you. If you are not sure, take **Groq**: it is free to start. Get its key, paste it, press **Connect**, choose a model and press **Use this model**. [Compare the AI choices](ai-providers.md).

![The AI step, with eight choices](../images/setup-ai.png)

You can press **Skip for now** and connect both later in **Settings**. Without YouTube the app cannot search. Without an AI you can still search, save and plan by hand.

## 3. Find your niche

A niche is a small, clear subject for a channel. "Cooking" is too wide. "Cheap dinners for students" is a niche.

![The Home page for a new user, with one question to answer](../images/home-start.png)

1. Choose who you are:
   - **I am starting a new channel:** type what you like, or press an example.
   - **I already have a channel:** paste the link of your channel. The app looks at your videos first.
2. For better results, open **More about me**. You can say who should watch, the language and country, if you want to show your face, how much time and money you have, and what to leave out. You also choose how thorough the app should be: 3, 5 or 10 searches.
3. Press **Find my niches**.

The first time you use an AI, the app shows what it will send. Read it and press **OK, continue**.

![The app shows its steps while it works](../images/niche-working.png)

This takes about a minute. Keep the page open. With a free AI it can take longer.

![Three niches to choose from, each with a button to choose it](../images/niche-choose.png)

Now compare the niches:

- **See the videos** opens the niche with the real videos behind it. Always look at them, because the AI can be wrong.
- **Tick to compare** puts two or more niches side by side.
- **Not for me** hides a niche. You can bring it back.
- **Choose this niche** makes it yours. The app then looks for 10 ideas right away.

The page of a niche tells you who watches, why it may suit you, what could be difficult and what the app does not know. Below that are the videos, the channels and a few questions to ask yourself.

![The page of one niche](../images/niche-details.png)

You can choose another niche at any time under **My niche**.

### Without AI, or with full control

Open **More about me** and press **Choose the searches myself**. You type the searches, look at the videos and add your own niche.

## 4. Pick an idea

![New ideas for the chosen niche](../images/ideas-new.png)

- **More about this idea** shows the first sentences, the steps, how much work it is and the videos behind it.
- **Save for later** keeps the idea under **My ideas**.
- **Make this video** starts the video.

### More ways to get ideas

Open **My ideas → Get new ideas**:

![Four ways to get new ideas](../images/ideas-ways.png)

| Choice                          | What to do                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Ideas for my niche**          | Press **Give me 10 ideas**. Under **More options** you choose how many, for whom and which kind               |
| **What viewers ask**            | Paste up to 10 video links, press **Read the comments**, then **Find the questions**. Save good ones as ideas |
| **Does it exist already?**      | Type your own ideas, one on each line. The app shows similar videos that you already loaded                   |
| **Ideas from another language** | Compare a subject in two languages and see what is missing in yours. This uses 2 searches                     |

### All your ideas in one place

**My ideas** shows what is an idea, what you are making and what is published. Type your own idea at the top and press **Add**.

![The board of ideas, with columns for ideas, making it and published](../images/ideas-board.png)

## 5. Make the video

A video has five parts. Everything is saved by itself, so you can stop at any time.

**1. Title.** Keep it, change it, or press **Suggest titles** and take one with **Use this**. Choose the day you want to publish.

![The title part of a video](../images/video-title.png)

**2. Plan.** Press **Write a first plan for me**, or fill it in yourself. Then change what does not fit. **Write again** makes a new version of one field only.

![The plan part of a video, filled in](../images/video-plan.png)

**3. Script.** Press **Write a first script for me**. You also get a text to put under the video, and tags. Change the script until it sounds like you. Check every place marked `[Check: …]`, because the AI can be wrong about facts.

![The script part of a video](../images/video-script.png)

**4. Check.** Simple rules show what is good and what to look at. **Ask the AI for tips** gives more advice. Then film your video and upload it to YouTube yourself. OpenNiche does not upload anything.

![The check part of a video, with a list of rules](../images/video-check.png)

**5. After.** When the video is online, paste its link and write down what worked. The app can show how many views it has.

![The part for after the video is online](../images/video-after.png)

## 6. Come back the next day

**Home** always shows the videos you are working on and the next thing to do for each one.

![The Home page with two videos and an idea](../images/home.png)

Under **My videos** you find all videos, and two more pages:

- **Calendar** shows your videos by day. **Save for my phone or Google calendar** makes a calendar file.

  ![The calendar with one planned video](../images/calendar.png)

- **Learn from a video** explains how a good video is made. On YouTube, open **Show transcript** under a video, copy the text and paste it here.

  ![The page to paste the text of a video](../images/learn.png)

## 7. Look around on YouTube

### Search YouTube

Type a subject and press **Search**. Under **More options** you choose the date, length, country, language and order. **Narrow the results** hides videos you do not want, such as those of very big channels. It is free.

![Search results for the word history](../images/search-results.png)

The yellow box in the picture appears only when estimates are on. [Read about estimates](#estimates).

Tick videos to do something with them. A bar opens at the bottom: save them, add them to a niche, see what viewers ask, compare their pictures, or save them as a table file.

![A bar with actions for three ticked videos](../images/search-ticked.png)

**Keep this search** saves the search under **My saved searches**. There the app can check it every day, which uses 1 search a day.

### Saved videos

Everything you saved, with your notes, folders and labels. Tick videos to change several at once.

![Saved videos with a folder and a label](../images/saved.png)

### Other channels

Paste the link of a channel, or type its name like `@name`, and press **Show it**. Look at its videos and press **Follow** to hear about new ones.

![The channels you follow](../images/channels.png)

- **What is new** shows new videos and changed titles.
- **Compare** puts 2 to 5 channels side by side.
- **Work together** shows channels you follow that are about your size.

![News about a changed title](../images/channels-news.png)

There is also a [browser extension](../../extension/README.md) that sends a video or channel from your browser to the app.

### More tools

This page shows four other apps from the maker of OpenNiche, for the work after planning: voice, video, Shorts and subtitles. They are separate, and their full versions cost money. You do not need them to use OpenNiche.

![The page with four other apps](../images/tools.png)

## 8. Settings

| Section      | What you can do                                                                    |
| ------------ | ---------------------------------------------------------------------------------- |
| **YouTube**  | Check, replace or delete your key. See what you used today. Set lower limits       |
| **AI**       | Change the AI or the model, and test if it works well                              |
| **Searches** | Choose the country, language and dates every search starts with. Turn on estimates |
| **My data**  | Save or restore a backup. Delete YouTube data, or everything                       |
| **App**      | Light or dark, notifications, and use with an AI assistant                         |

![The YouTube settings](../images/settings-youtube.png)

![The AI settings](../images/settings-ai.png)

### Estimates

Estimates show which videos did better than usual for their channel. They are off at the start. YouTube's rules do not allow apps to calculate such numbers without approval, and OpenNiche does not have this approval. YouTube could limit the API access of your Google project. Read the text in **Settings → Searches** before you turn them on.

![The settings for searches and estimates](../images/settings-research.png)

### Backups

Save a backup now and then under **Settings → My data**. It has your research and settings, but not your keys.

![The data settings, with backup and restore](../images/settings-data.png)

### Dark theme

Under **Settings → App** you choose light, dark, or the same as your system.

![The Home page in the dark theme](../images/home-dark.png)

## 9. What it costs

OpenNiche is free. YouTube gives you 100 free searches a day. The box at the bottom of the menu shows how many are left.

| What you do                      | Searches                             |
| -------------------------------- | ------------------------------------ |
| Find my niches                   | 3, 5 or 10, depending on your choice |
| Search YouTube                   | 1 for each page of up to 50 videos   |
| The same search within 24 hours  | 0                                    |
| Ideas, titles, plans and scripts | 0                                    |
| Read comments, look at a channel | 0, but it uses a few other requests  |

The searches fill up again at midnight Pacific time. The AI has its own limits and prices, which depend on the company you chose.

## 10. Tips

- Start with something you really like. You will make many videos about it.
- Look at the videos behind a niche before you choose it. Small channels with many views are a good sign.
- Use the AI's texts as a first version, never as the last one.
- Video details disappear after 30 days, because YouTube asks for this. Your notes and ideas stay. Press **Load details again** to see them.
- Something does not work? Read [When something goes wrong](problems.md), or open **Help** in the app.
