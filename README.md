# Just Another Planner

En personlig planerare för 2027 som en installerbar webbapp (PWA). Fungerar på iPhone (Lägg till på hemskärmen) och i Edge/Chrome på Windows, och synkar mellan enheterna via Firebase.

**Vyer:** Idag (dagens plan, topp 3, vatten, sömn, rörelse, vanor, läsning, check-in, streaks, listan), Vecka (dra och släpp, skriv händelser på vanlig svenska), 2027 (årets ord, mål, livshjul, året i pixlar), Kartor (tankekartor per område) och Anteckningar. Google Kalender kan visas live (bara läsning) via ett litet Apps Script i ditt eget Google-konto.

Ingen personlig data finns i koden. Startinnehåll läses in från en `#setup=`-länk och sparas sedan i ditt konto.

## Utveckling

```sh
npm install
npm run dev      # lokal server
npm test         # tolkens tester
npm run build    # bygger till dist/
```

## Synk (valfritt)

Utan konfiguration sparas allt lokalt i webbläsaren. För synk mellan enheter:

1. Skapa ett Firebase-projekt, slå på **Authentication → E-post/lösenord** och **Firestore**.
2. Klistra in webbappens `firebaseConfig` i `src/config.ts`. Värdena är publika identifierare; det är säkerhetsreglerna nedan som skyddar datan.
3. Firestore-regler:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## Publicering

`.github/workflows/pages.yml` bygger och publicerar till GitHub Pages vid varje push till `main` (Settings → Pages → Source: GitHub Actions).
