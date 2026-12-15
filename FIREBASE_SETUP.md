# Online Leaderboard Setup (Firebase)

NEON ONSLAUGHT works out of the box with a leaderboard saved on each device. Follow these steps once to switch on a shared online leaderboard so everyone sees the same scores. It takes about five minutes and is free.

## 1. Create a Firebase project

1. Go to <https://console.firebase.google.com> and sign in with a Google account.
2. Click **Create a project** (or **Add project**).
3. Name it something like `neon-onslaught`. Google Analytics can be switched off.
4. Click **Create project**, then **Continue**.

## 2. Create a Realtime Database

1. In the left menu open **Build → Realtime Database**.
2. Click **Create Database**.
3. Pick any location (United States is fine).
4. Choose **Start in locked mode** and click **Enable**.

## 3. Paste the security rules

Open the **Rules** tab, replace everything with the block below, and click **Publish**.

```json
{
  "rules": {
    "scores": {
      ".read": true,
      "$board": {
        ".indexOn": ["score"],
        "$id": {
          ".write": "!data.exists()",
          ".validate": "newData.hasChildren(['name', 'score', 'ts']) && newData.child('name').isString() && newData.child('name').val().length <= 16 && newData.child('score').isNumber() && newData.child('score').val() >= 0 && newData.child('score').val() <= 1000000000000000000 && newData.child('ts').val() == now"
        }
      }
    }
  }
}
```

These rules let anyone read scores and add new ones, but nobody can edit or delete an existing score through the game.

## 4. Copy the database URL

At the top of the **Data** tab you will see a URL such as:

```
https://neon-onslaught-default-rtdb.firebaseio.com/
```

(It may end in `.europe-west1.firebasedatabase.app` instead, depending on the location you picked.)

## 5. Put the URL in the game

Open `js/config.js` and paste the URL between the quotes:

```js
export const FIREBASE_DB_URL = 'https://neon-onslaught-default-rtdb.firebaseio.com';
```

Commit and push. Once GitHub Pages updates, the leaderboard screens will show **ONLINE** instead of **THIS DEVICE ONLY**.

## Cleaning up bad scores

If someone posts a silly name or score, open **Realtime Database → Data** in the Firebase console, expand `scores`, find the entry and click the trash icon.
