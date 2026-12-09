# Espresso Journal: setting it up

This guide gets the app onto your Samsung S21 and backing up to your own Google Drive. You do it once, and it takes about 30 minutes. You never need to type any code. Everything is clicking and copying.

Your app will live at: **https://yompsdoops.github.io/Coffee/**

Do the steps **in this order**. Each one prepares the next, and doing them out of order is the usual reason the first deploy fails.

The app works without the Google part (step 3). If you skip it you still get a working journal on your phone, just without the automatic Drive backup. You can do step 3 later, then step 5 again.

---

## 1. Make the repository Public

GitHub Pages (which turns the app's files into a web address) is only free for **Public** repositories.

1. On a computer, go to **https://github.com/YompsDoops/Coffee** and sign in.
2. Click **Settings** (the tab along the top of the repository). Stay on **General** and scroll right to the bottom, to the **Danger Zone**.
3. Click **Change visibility** → **Change to public**, and confirm (GitHub may ask you to type the repository name, or your password).

Public means anyone can read the app's code. Your journal is **not** in the repository: it lives on your phone and in your own Google Drive. The Google "Client ID" from step 3 isn't a password either.

## 2. Turn on GitHub Pages

1. Still in the repository's **Settings**, click **Pages** in the left-hand list.
2. Under **Build and deployment**, find **Source** and choose **GitHub Actions**. It saves by itself.

## 3. Create the Google "key" and give it to the app

This lets the app save a backup copy of your journal in your own Google Drive. It can only see the files it created itself, never the rest of your Drive.

Google renames its menus now and then, so some steps give two names. Look for either.

1. Go to **https://console.cloud.google.com** and sign in with the Google account whose Drive you want to use.
2. If it asks you to agree to terms, tick the box and continue.
3. At the top of the page, click the project drop-down (next to "Google Cloud"), then **New project**. Name it `Espresso Journal`, click **Create**, then make sure that project is selected in the drop-down.
4. **Turn on the Google Drive API.** Open the menu (three lines, top left) → **APIs & Services** → **Library**. Search for `Google Drive API`, click it, then click **Enable**. (If you skip this, every sync fails and Settings says the Google Drive API isn't turned on.)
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
9. A box shows **Your Client ID**. It ends in `.apps.googleusercontent.com`. Click the copy icon beside it.
10. Give it to the app. Go to **https://github.com/YompsDoops/Coffee** → **Settings** → **Secrets and variables** → **Actions**.
    - Click the **Variables** tab (**not** "Secrets").
    - Click **New repository variable**.
    - **Name**: `GOOGLE_CLIENT_ID` (capital letters and underscores, exactly like that)
    - **Value**: paste the Client ID you copied
    - Click **Add variable**.

## 4. The app's code goes onto `main`

The finished app is waiting on a separate branch. When you tell Claude "go", **Claude merges it into `main` for you**. You don't need to touch branches or pull requests.

That merge starts the first deploy automatically (you'll see it under the **Actions** tab).

## 5. Deploy, and wait for the green tick

1. In the repository, click the **Actions** tab, then **Deploy to GitHub Pages** in the left-hand list.
2. If a run already happened **before** you finished steps 1 to 3 (for example the merge came first, or you added the variable afterwards), start a fresh one: click **Run workflow** (on the right), then the green **Run workflow** button.
3. Wait for the circle beside the newest run to turn into a **green tick** (about two minutes).
4. Open **https://yompsdoops.github.io/Coffee/**. You should see your journal. This is your app's address. Bookmark it.

Any time you add or change the `GOOGLE_CLIENT_ID` variable, do this step again so the app picks it up.

If the run shows a red cross instead, see "If something goes wrong" at the bottom.

## 6. Put it on your S21

1. On your phone, open **Chrome** and go to **https://yompsdoops.github.io/Coffee/**.
2. Tap the **⋮** menu (three dots, top right), then **Add to Home screen** (it may say **Install app**). Tap **Install**.
3. An Espresso Journal icon (a cream cup on black) appears on your home screen. Open it from there. It opens full screen, like any other app, and works with no signal.
4. Connect Google Drive: in the app tap **Settings** (bottom right) → **Google Drive** → **Connect**.
5. Google asks you to choose your account. You'll then see a screen headed **"Google hasn't verified this app"**. **This is expected.** It appears because the app is just for you and hasn't been through Google's public review. It is safe. Tap **Advanced** (small grey link at the bottom left), then **Go to Espresso Journal (unsafe)**. On the next screen tap **Continue** or **Allow**.
6. Back in the app, Settings should say **Connected**. From now on your journal backs itself up whenever you log something and have signal. You only see the "hasn't verified" screen once.

## 7. How updates arrive

When a new version of the app is published, the next time you open it a cream bar appears near the bottom saying **New version available — Reload**. Tap **Reload** and you're on the new version. Your journal is untouched. If you ignore the bar nothing breaks, and you can reload whenever you like.

## 8. Keep a backup file as well

Your journal is saved on your phone and in your Drive, but a copy you can hold is worth having.

1. In the app tap **Settings** → **Backup** → **Export backup file**. It saves a file to your phone (look in **Downloads**).
2. Copy it somewhere safe, such as email it to yourself.
3. To restore, use **Import backup file** in the same place. It merges with what is already there.

Do this before any big change, and now and then anyway.

## 9. Important: never rename the repository or your GitHub username without a backup

The app's address, and the Google permission you gave it, are tied to the exact name `YompsDoops` and `Coffee`. If either name changes, the address changes, the app on your phone and its saved journal no longer connect to the new address, and Google's key stops working.

**Before you rename anything, do step 8 (Export backup file).** Afterwards you'd need to redo step 2, add the new address under *Authorised JavaScript origins* (step 3.8), redo steps 5 and 6, and import your backup.

---

## If something goes wrong

**The deploy on GitHub shows a red cross.**
Click it, then the failed job, to see which step failed. The most common causes:
- **GitHub Pages isn't set to "GitHub Actions"** (step 2), or the repository isn't **Public** (step 1). The failed step is usually called *configure-pages* or *deploy*. Fix it, then **Run workflow** again (step 5).
- **The tests failed** (the failed step is called *npm test*). That's a problem in the code, not your setup. Tell Claude.

**Settings in the app says "Sync isn't set up yet".**
The app was built without the Google key. Check, in **Settings** → **Secrets and variables** → **Actions** on GitHub:
- The variable exists and its name is exactly `GOOGLE_CLIENT_ID`.
- It is under the **Variables** tab, not under **Secrets**. (A secret with that name doesn't work. Add it again as a variable.)

Then do step 5 (**Run workflow**, wait for the green tick). On the phone, close the app completely and open it again; when **New version available — Reload** appears, tap **Reload**.

**Sync fails, and Settings → Google Drive says the Google Drive API isn't turned on** (or mentions **403** or "has not been used in project").
The Drive API isn't enabled for your Google Cloud project. Do step 3.4, wait a few minutes, then tap **Sync now** in Settings.

**The banner says "Sync failed".**
Open **Settings** → **Google Drive**: the reason is shown under "Sync failed". Often it's just no signal, or Google asked you to sign in again; tap **Sync now** to retry. If it keeps failing, tap **Disconnect**, then **Connect** again. Your journal on the phone is never lost by this.

**The app shows an old version.**
Close the app completely (swipe it away from recent apps) and open it again. The **New version available — Reload** bar should appear within a minute; tap **Reload**. If it never does, open **https://yompsdoops.github.io/Coffee/** in Chrome, and check on a computer that the green tick appeared under the **Actions** tab on GitHub after your last change.

**Google Drive shows two `journal.json` files.**
This can happen if two phones or browsers connected at the same moment before either had finished its first backup. The app handles it: every sync reads **all** the `journal.json` files in the folder, combines them, and saves the result into the oldest one, so every device ends up on the same file and nothing is lost. **Leave both files where they are. Don't delete either.**

**Google Drive shows two `Espresso Journal` folders.**
Don't delete either. Export a backup file on each device you use (step 8) and tell Claude.

**The Google sign-in says "Error 400: origin_mismatch" or "redirect_uri_mismatch".**
The address you typed under *Authorised JavaScript origins* in step 3.8 isn't exactly `https://yompsdoops.github.io`. Go back to **Credentials**, click your client, correct it, and save. It can take a few minutes to take effect.
