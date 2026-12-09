# Espresso Journal: setting it up

This guide gets the app onto your Samsung S21 and backing up to your own Google Drive. You do it once, and it takes about 30 minutes. You never need to type any code. Everything is clicking and copying.

Your app will live at: **https://yompsdoops.github.io/Coffee/**

The app works without any of the Google steps. Steps 1 and 4 alone give you a working journal on your phone. Steps 2 and 3 add the automatic backup to Google Drive.

---

## 1. Put the app on the internet (GitHub)

The app's files live in the GitHub repository `YompsDoops/Coffee`. GitHub Pages turns them into a web address.

1. On a computer, go to **https://github.com/YompsDoops/Coffee** and sign in.
2. The finished app is on a branch called `build`. To make it live, it has to be merged into `main`. Click **Pull requests**, open the pull request for `build`, and click **Merge pull request**, then **Confirm merge**. (If there isn't one, click **New pull request**, set *base* to `main` and *compare* to `build`, then **Create pull request**, then merge it.)
3. Click **Settings** (the tab along the top of the repository), then **Pages** in the left-hand list.
4. Under **Build and deployment**, find **Source** and choose **GitHub Actions**. It saves by itself.
5. Click the **Actions** tab. You'll see a run called "Deploy to GitHub Pages". Wait for the circle beside it to turn into a green tick (about two minutes).
6. Open **https://yompsdoops.github.io/Coffee/**. You should see your journal. This is your app's address. Bookmark it.

If the run shows a red cross instead, see "If something goes wrong" at the bottom.

## 2. Create the Google "key" so the app can use your Drive

This lets the app save a backup copy of your journal in your own Google Drive. It can only see the files it created itself, never the rest of your Drive.

1. Go to **https://console.cloud.google.com** and sign in with the Google account whose Drive you want to use.
2. If it asks you to agree to terms, tick the box and continue.
3. At the top of the page, click the project drop-down (next to "Google Cloud"), then **New project**. Name it `Espresso Journal`, click **Create**, then make sure that project is selected in the drop-down.
4. Turn on Google Drive: open the menu (three lines, top left) → **APIs & Services** → **Library**. Search for `Google Drive API`, click it, then click **Enable**.
5. Set up the consent screen: menu → **APIs & Services** → **OAuth consent screen** (it may be called **Google Auth Platform** → **Branding**). Click **Get started** if you see it.
   - **App name**: `Espresso Journal`
   - **User support email**: choose your own email
   - **Audience**: choose **External**
   - **Contact email**: your own email
   - Agree to the policy, then **Create**.
6. Give it the one permission it needs: in the left-hand list click **Data Access** (or **Scopes**), then **Add or remove scopes**. In the filter box type `drive.file`, tick the row ending `/auth/drive.file`, click **Update**, then **Save**.
7. Make it available to you: click **Audience** (or **Publishing status**) and click **Publish app**, then **Confirm**. It should now say **In production**. You do not need Google to "verify" the app, because it only uses the `drive.file` permission.
8. Make the key: menu → **APIs & Services** → **Credentials** → **Create credentials** → **OAuth client ID**.
   - **Application type**: **Web application**
   - **Name**: `Espresso Journal`
   - Under **Authorised JavaScript origins** click **Add URI** and type exactly: `https://yompsdoops.github.io`  (no slash on the end, and nothing after it)
   - Leave "Authorised redirect URIs" empty.
   - Click **Create**.
9. A box shows **Your Client ID**. It ends in `.apps.googleusercontent.com`. Click the copy icon beside it and keep that window handy. It isn't a password, but don't share it widely.

## 3. Give the key to the app

1. Go to **https://github.com/YompsDoops/Coffee** → **Settings** → **Secrets and variables** → **Actions**.
2. Click the **Variables** tab (not "Secrets").
3. Click **New repository variable**.
   - **Name**: `GOOGLE_CLIENT_ID` (capital letters, exactly like that)
   - **Value**: paste the Client ID you copied
   - Click **Add variable**.
4. Rebuild the app so it picks the key up: click the **Actions** tab → **Deploy to GitHub Pages** (left-hand list) → **Run workflow** → **Run workflow**. Wait for the green tick.

## 4. Put it on your S21

1. On your phone, open **Chrome** and go to **https://yompsdoops.github.io/Coffee/**.
2. Tap the **⋮** menu (three dots, top right), then **Add to Home screen** (it may say **Install app**). Tap **Install**.
3. An Espresso Journal icon (a cream cup on black) appears on your home screen. Open it from there. It opens full screen, like any other app, and works with no signal.
4. Connect Google Drive: in the app tap **Settings** (bottom right) → **Google Drive** → **Connect**.
5. Google asks you to choose your account. You'll then see a screen headed **"Google hasn't verified this app"**. **This is expected.** It appears because the app is just for you and hasn't been through Google's public review. It is safe. Tap **Advanced** (small grey link at the bottom left), then **Go to Espresso Journal (unsafe)**. On the next screen tap **Continue** or **Allow**.
6. Back in the app, Settings should say **Connected**. From now on your journal backs itself up whenever you log something and have signal. You only see the "hasn't verified" screen once.

## 5. How updates arrive

When a new version of the app is published, the next time you open it a cream bar appears near the bottom saying **New version available — Reload**. Tap **Reload** and you're on the new version. Your journal is untouched. If you ignore the bar nothing breaks, and you can reload whenever you like.

## 6. Keep a backup file as well

Your journal is saved on your phone and in your Drive, but a copy you can hold is worth having.

1. In the app tap **Settings** → **Backup** → **Export backup file**. It saves a file to your phone (look in **Downloads**).
2. Copy it somewhere safe, such as email it to yourself.
3. To restore, use **Import backup file** in the same place. It merges with what is already there.

Do this before any big change, and now and then anyway.

## 7. Important: never rename the repository or your GitHub username without a backup

The app's address, and the Google permission you gave it, are tied to the exact name `YompsDoops` and `Coffee`. If either name changes, the address changes, the app on your phone and its saved journal no longer connect to the new address, and Google's key stops working.

**Before you rename anything, do step 6 (Export backup file).** Afterwards you'd need to redo steps 2 to 4 with the new address, and import your backup.

---

## If something goes wrong

**The banner says "Sync failed".**
Usually it's just no signal, or Google asked you to sign in again. Tap the banner to retry. If it keeps failing, go to **Settings** → **Google Drive**, tap **Disconnect**, then **Connect** again. Your journal on the phone is never lost by this.

**The app shows an old version.**
Close the app completely (swipe it away from recent apps) and open it again. The **New version available — Reload** bar should appear within a minute; tap **Reload**. If it never does, open **https://yompsdoops.github.io/Coffee/** in Chrome, and check on a computer that the green tick appeared under the **Actions** tab on GitHub after your last change.

**Google Drive shows two `journal.json` files.**
This can happen if you connected from two phones or browsers at the same time before either had finished its first backup. Nothing is lost. In Google Drive, open each file's **Details** (right-click → **View details**) and keep the one with the later **Modified** date. Move the other to the bin. Then tap **Sync now** in the app's Settings.

**The deploy on GitHub shows a red cross.**
Click it, then the failed job, to see which step failed. The most common cause is a typo in the variable name in step 3. It must be exactly `GOOGLE_CLIENT_ID`, and it must be under **Variables**, not **Secrets**. Fix it and use **Run workflow** again.

**The Google sign-in says "Error 400: origin_mismatch" or "redirect_uri_mismatch".**
The address you typed under *Authorised JavaScript origins* in step 2 isn't exactly `https://yompsdoops.github.io`. Go back to **Credentials**, click your client, correct it, and save. It can take a few minutes to take effect.
