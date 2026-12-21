# MarvelVault — Guide de mise en ligne (Gratuit)

Ce projet contient tout le code de **MarvelVault** (React + Vite + Tailwind CSS + Firebase).

---

## Étape 1 : Créer ta base de données gratuite sur Firebase (5 min)

1. Va sur [console.firebase.google.com](https://console.firebase.google.com/) et crée un nouveau projet (ex. `marvelvault`).
2. Dans le menu de gauche :
   - **Build > Authentication** → Clique sur **Commencer** → Active **Anonyme (Anonymous)**.
   - **Build > Firestore Database** → Clique sur **Créer une base de données** → Choisis le mode **Production** (région `northamerica-northeast1` pour Montréal).
3. Dans Firestore, va dans l'onglet **Règles (Rules)** et colle ceci, puis clique sur **Publier** :

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read: if request.auth != null;
      allow write: if request.auth != null && request.auth.uid == userId;
    }
    match /groups/{groupId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

4. Clique sur l'engrenage (Paramètres du projet) > **Vos applications** > icône **Web (`</>`)** > Enregistre l'application.
5. Garde sous la main les 6 valeurs affichées (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).

---

## Étape 2 : Mettre le site en ligne sur Vercel (5 min)

1. Crée un compte gratuit sur [github.com](https://github.com) et crée un nouveau dépôt (ex. `marvelvault`).
2. Glisse-dépose tous les fichiers de ce ZIP dans ton dépôt GitHub (bouton **Add file > Upload files**).
3. Va sur [vercel.com](https://vercel.com), connecte-toi avec GitHub et clique sur **Add New > Project**.
4. Importe ton dépôt `marvelvault`.
5. Avant de cliquer sur **Deploy**, ouvre la section **Environment Variables** et ajoute les 6 clés de Firebase :
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
6. Clique sur **Deploy** ! En 1 minute, tu auras ton lien public (ex. `https://marvelvault.vercel.app`) à envoyer à tes amis.

---

## Comment faire des mises à jour plus tard ?

Dès que tu veux ajouter un nouveau film, changer le design ou ajouter une fonctionnalité (ex. les séries Disney+), reviens me voir dans Gemini : je te donne le fichier mis à jour, tu le remplaces dans GitHub, et Vercel redéploie ton site automatiquement en 30 secondes.
