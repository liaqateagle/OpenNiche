# When something goes wrong

| What you see                                    | What to do                                                                                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| YouTube does not accept this key                | Copy the whole key again. A new key can take a few minutes to work                                                   |
| YouTube Data API v3 is not turned on            | Open the API's page, check the project at the top, press **Enable** and wait a few minutes                           |
| The key is limited to other services            | Under **API restrictions**, choose YouTube Data API v3                                                               |
| The key works only from certain places          | Set **Application restrictions** to None                                                                             |
| Today's amount is used up                       | Wait until midnight Pacific time. Saved work and repeated searches still work                                        |
| You reached your own limit                      | Raise it in **Settings → YouTube**                                                                                   |
| You reached your limit with the AI provider     | Wait as long as the message says, or choose another provider                                                         |
| Too much text for the model                     | Choose a model that can read more, or use fewer videos                                                               |
| The answer has the wrong form                   | Try again, or choose a larger model                                                                                  |
| Nothing answered at this address                | Start Ollama or your AI program, and check the address                                                               |
| Details are not on this computer                | YouTube data is deleted after 30 days. Press **Load details again**                                                  |
| The key could not be kept in the password store | On Linux, install and unlock a keyring such as GNOME Keyring or KWallet. Or use the key only until you close the app |

## Windows warns about the installer

The installer is not signed yet, so Windows does not know who made it.

1. Check that you downloaded the file from [this project's release page](https://github.com/liaqateagle/OpenNiche/releases).
2. To be sure that the file is complete and unchanged, run `Get-FileHash` with the name of the file in PowerShell. Compare the result with `SHA256SUMS.txt` on the release page.
3. In the blue Windows message, press **More info**, then **Run anyway**.

If you prefer, [build the app from source](../../README.md#install).

## Report a problem

Open an issue and describe the steps. Remove keys and private information from texts and screenshots first.
