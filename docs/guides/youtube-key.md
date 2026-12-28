# Get a free YouTube key

You need a Google account. YouTube gives every project a free daily limit: 100 searches and 10,000 units for everything else.

1. [Create a project](https://console.cloud.google.com/projectcreate) in the Google Cloud console. Any name is fine.
2. Open [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com), check that your project is selected at the top, and press **Enable**.
3. Open [Credentials](https://console.cloud.google.com/apis/credentials), press **Create credentials**, then **API key**.
4. Under **API restrictions**, choose only **YouTube Data API v3**. If someone finds your key, they cannot use it for other Google services.
5. Leave **Application restrictions** on **None**. The other choices are for websites and phone apps, and would block OpenNiche.
6. Copy the key. In OpenNiche, paste it in the welcome steps or under **Settings → YouTube**, and press **Check and save**.

Google may show its pages differently over time. The names of the buttons usually stay close to these.

## Keep it safe

- Do not share your key, and do not put it in screenshots.
- Use one project for OpenNiche. Google does not allow several projects to get more quota.
- If your key becomes public, delete it on the Credentials page and make a new one.

## How the limit is used

| Action                                     | Searches | Units   |
| ------------------------------------------ | -------- | ------- |
| Search, for each page of up to 50 videos   | 1        | up to 2 |
| The same search again within 24 hours      | 0        | 0 to 2  |
| Last 50 uploads of a channel               | 0        | 3       |
| Compare with the channel, for each channel | 0        | about 2 |
| Comments, for each video                   | 0        | 1       |

The limit starts again at midnight Pacific time. You can set lower limits in **Settings → YouTube**.
