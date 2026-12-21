# Set up the BizOps Hub cloud

This is for the Managing Director. You do not need to write code. You will click through the Firebase website, then sign in on the board once.

The board is the page at:

**https://lesmallari.github.io/central-ops-board/**

It only works after the steps below. Until then the status pill at the top tells you what is wrong, in plain language, instead of a blank board.

There is **one** config file: `firebase-config.js`. Do not paste the config anywhere else.

---

## What is already in that file

`firebase-config.js` already contains a web config for a Firebase project named **central-ops-board**.

1. Open [the Firebase console](https://console.firebase.google.com/).
2. Look at the project list.
3. If **central-ops-board** is there, keep the file as it is and start at step 3 below.
4. If it is **not** there, that config is not your project. Create a project (step 1) and replace the whole config (step 2).

Google accepts the key that is in the file today, but email sign-in is not turned on for it yet. That is what these steps turn on. This update does not delete tickets.

---

## 1. Create or open the Firebase project

1. Go to [https://console.firebase.google.com/](https://console.firebase.google.com/) and sign in with the Google account that should own the board.
2. If you see **central-ops-board**, click it and skip to step 3.
3. If you do not, click **Add project**.
4. Type a name (for example `central-ops-board`) and follow the prompts. You can turn off Google Analytics. Click **Create project**, then **Continue**.

## 2. Paste the web app config into the one file

Do this only if you created a new project, or if the project you opened has no web app yet.

1. In the left panel, click the **gear icon** next to **Project overview**, then **Project settings**.
2. Scroll to **Your apps**.
3. If a web app is already listed (`</>`), click it. Under **SDK setup and configuration**, choose **Config**. Copy the whole `firebaseConfig` object.
4. If there is no web app, click **Add app**, choose **Web** (`</>`), nickname it `BizOps Hub`, and click **Register app**. Copy the `firebaseConfig` object. You can skip the rest of that wizard.
5. Open `firebase-config.js` in this project. Replace only the object that starts with `apiKey`. Leave the rest of the file alone. Save.
6. The GitHub Pages site uses that file after this update is merged. You do not run a build.

## 3. Create the Firestore database

1. In the left panel, open **Databases & Storage**, then **Firestore**.
2. Click **Create database**.
3. If it asks for an edition, choose **Standard edition** and click **Next**. Leave the Database ID as `(default)`.
4. Location: choose **asia-southeast1 (Singapore)**. This cannot be changed later. If the location is already chosen and greyed out, leave it — the first database in a project locks the location.
5. Starting mode: choose **Production mode**. That starts locked, which is what we want. Do **not** choose Test mode.
6. Click **Create**.

If the database already exists, do not create a second one and do not delete it. Existing tickets, if any, live in this database under:

`artifacts / mcps-bizops-hub / public / data / tickets`

The board still uses that exact path. It does not rename or delete those tickets.

## 4. Turn on email and password sign-in

1. In the left panel, open **Security**, then **Authentication**.
2. If you see **Get started**, click it.
3. Open the **Sign-in method** tab.
4. Click **Email/Password**.
5. Enable the **Email/Password** switch (the first one).
6. Leave **Email link (passwordless sign-in)** off.
7. Click **Save**.

Do not enable Anonymous. The board no longer uses it.

## 5. Create the Managing Director login first

1. Stay in **Security → Authentication**.
2. Open the **Users** tab.
3. Click **Add user**.
4. Type the email `les.mallari@gmail.com` in lowercase, exactly like that, and a password. Write the password down somewhere safe.
5. Click **Add user**.

Do **not** add the coordinators yet. Only `les.mallari@gmail.com` can claim Managing Director access. Create that user first in Firebase Authentication, with exactly that lowercase email.

## 6. Publish the security rules

The rules are the file `firestore.rules` in this project. They refuse everyone except signed-in staff. They are not the open "test mode" rules.

**In the console (do this):**

1. Open **Databases & Storage → Firestore**.
2. Open the **Rules** tab.
3. Select everything in the editor and delete it.
4. Paste the full contents of `firestore.rules`.
   On the live board you can also open **Cloud Sync** and click **Copy security rules**, then paste that.
5. Click **Publish**.

**Optional, only if you already use a terminal:**

```bash
npx -y firebase-tools@latest login
npx -y firebase-tools@latest deploy --only firestore:rules --project central-ops-board
```

Change `central-ops-board` if your project id is different. The console steps above are enough on their own.

## 7. Allow the GitHub Pages website to sign people in

1. Open **Security → Authentication**.
2. Open the **Settings** tab.
3. Under **Authorized domains**, click **Add domain**.
4. Type `lesmallari.github.io` and confirm.
   Do not type `https://` and do not type the `/central-ops-board` part.
5. If you will ever open the board on your own computer, also add `localhost`. Projects created after 28 April 2025 do not include `localhost` automatically.

`central-ops-board.firebaseapp.com` is usually already on the list. Leave it.

## 8. Claim Managing Director access (no code)

1. Open **https://lesmallari.github.io/central-ops-board/** after this update is on the site.
2. The status pill should say **Not signed in**.
3. Sign in as `les.mallari@gmail.com` with the password from step 5. Other emails do not see the claim button.
4. The page **Claim Managing Director access** appears. Type your name if you want, then click **I am the Managing Director**.
5. That button works once. It writes your email into the staff list. You do not edit code and you do not create the database path by hand.

If the pill says something else, it is telling you which step is still missing (no config, rules denying access, email sign-in is off, domain not authorized, database not created, or no network). Fix that step and reload.

## 9. Add the BizOps staff

Ticket owners (SC1, SC2, SC3, TC) are labels on a ticket. They are not logins. Each person still needs their own email.

For each person (the three sales coordinators and the tech coordinator):

1. **Security → Authentication → Users → Add user**. Use their real email and a password you share with them.
2. On the board, click **Staff** (only you see this).
3. Type that same email, their name, and **Coordinator — can create and edit tickets**.
4. Click **Add to staff list**.

Use **Viewer — can look, cannot edit** only if someone should see the board but not change it. Viewers cannot drag tickets or load samples. Only a Managing Director can delete a ticket or load sample tickets.

**If the Staff button is not available**, you can add the same entries by hand:

1. Open **Databases & Storage → Firestore → Data**.
2. Open the collection `artifacts`, document `mcps-bizops-hub`.
3. Open the subcollection `public`, document `data`.
4. Open the subcollection `allowlist`.
5. Click **Add document**. Use the person's email in lowercase as the **Document ID**.
6. Add these fields:

| Field | Type | Value |
| --- | --- | --- |
| email | string | the same lowercase email |
| role | string | `coordinator`, `viewer`, or `admin` |
| displayName | string | their name |

7. Save.

Do not delete your own admin row.

## 10. Check that it works

1. Reload the board. The pill must say **Connected to cloud**.
2. Click **New Request**, type a title, leave it in **Stage 1 — Intake**, and save. The ticket should appear without a refresh.
3. Open the same site in a private window and sign in as a coordinator. The same ticket should be there.
4. Try to drag that ticket to **In Progress** before the source email, priority, owner, and department checklist are filled in. The board must refuse and list what is missing. **Returned** is allowed.
5. Click **Cloud Sync**, then **Test now**. It should say the ping passed. That test does not change tickets.
6. Click **Export backup (.json)** once, so you have a copy on your computer.

Passwords are reset from the sign-in page: type the email, then **Email me a password reset link**.

---

## What happens to tickets that are already in Firestore

- They stay in `artifacts/mcps-bizops-hub/public/data/tickets`. Document ids are not renamed.
- **Backlog** and the old **Intake Verification** id move to **Stage 1 — Intake**. Old checklist rows are kept.
- **In Progress** and **Blocked** stay where they are. Blocked tickets that have no start time use their last update time so the 48-hour flag can show.
- Old **Completed** tickets stay on the board in **Stage 5 — Completed / Billed** and are marked **Legacy** when they do not already have signed COCA and RFB. They are not deleted and they are not sent back to Intake.
- The first time you or a coordinator opens the board, those adjustments are saved. Nothing is removed.
- New tickets get the next `BIZ-` number above 1000 and above any number already used, so they do not collide with older ids such as `BIZ-101`.
- If two people edit the same ticket, each save writes only the fields that person changed. A field the other person already changed is left as they saved it.

Sample tickets, if you load them, are new `BIZ-` numbers. They do not overwrite tickets that are already there. Only the Managing Director sees **Load sample tickets**.

## What the status pill means

| Pill | What to do |
| --- | --- |
| Connected to cloud | Nothing. The board is live. |
| Not signed in | Sign in. The tickets stay hidden until you do. |
| No Firebase config | Paste the web config into `firebase-config.js` (step 2). |
| Email sign-in is off | Step 4. |
| Domain not authorized | Step 7. Add the domain shown in the red banner. |
| Database not created | Step 3. |
| Rules denying access | Step 6. Publish `firestore.rules`. Do not publish rules that say `allow read, write: if true`. |
| Not on the staff list | You are signed in, but this email is not on the list. Only `les.mallari@gmail.com` can claim Managing Director, and only before anyone has claimed. Everyone else asks the MD to add them (step 9). |
| Can't reach the cloud | Check the internet connection and reload. |

## Roles

| Role | Who | Can do |
| --- | --- | --- |
| admin | Managing Director | Everything, including delete and sample tickets |
| coordinator | SC1, SC2, SC3, TC | Create and edit tickets. Cannot delete. |
| viewer | Optional | Look at the board only |

Every save stores who created the ticket, who last updated it, and a short history of stage and field changes.

## Rev. 2 — Multiple tickets per PO

One job is rarely one ticket. A purchase order can have a supply delivery, a mobilization, a variation, a repair, and more than one progress bill. Rev. 2 keeps those as separate tickets that share a PO / Job No., and it does not loosen the rule that billable work is not finished until it is billed.

**Ticket type (required on new tickets).** Step 0 is the pre-award capacity check. Supply, progress billing, PMS, repair, and P1 emergency are billable. Installation/mobilization, material requisition, warranty / backjob, permits and accreditation, budget requests, and variation orders are not billed on that ticket.

**PO / Job No.** Required for every type except Step 0, Costing / BOQ, P1 emergency, Budget Request, and Permits, Bonds & Accreditation. P1 can stay blank or use `P1-PENDING` until the PO arrives. A budget request can leave the SO Number blank for a general expense, or attach one for a job-related cash advance. Permits, bonds, and accreditation can also leave the SO Number blank. Older tickets with no number still open; the card shows `PO: missing` until someone fills it in.

**Amount (VAT-inclusive, ₱).** Only progress billing and variation orders carry an amount, and for those two it is required. Other types do not store one. The figure is VAT-inclusive so the PO summary can add it without a second tax guess.

**Stage 5.** Billable tickets, including older tickets that have no type, still need Stage 5 proof and an RFB, each with a date. Proof is signed COCA, a signed delivery receipt, or a signed service report. The allowed list is one constant (`PROOF_TYPES` in `sop.js`) so it can be narrowed to COCA later. Step 0, mobilization, material requisition, warranty / backjob, permits and accreditation, budget requests, and variation orders close with a completion note instead. A variation order is invoiced later on a progress-billing ticket, so its amount is not treated as billed. A budget request amount is the cash requested; it is not added to billed-to-date.

**Variation orders.** A client approval reference is required unless the priority is P1, in which case the card warns that VO approval is due within 48 hours. An amount of ₱100,000 or more shows an MD review badge. That badge does not block the save. The Managing Director still sees it.

**Budget requests.** Any department can open a cash advance or budget request. The requested peso amount is required. Quote No. and a client approval reference are not. An amount of ₱100,000 or more shows the same MD review badge as a variation order. The amount is not added to billed-to-date.

**PO summary.** Staff, including viewers, can open PO Summary. Billed to date is the sum of Stage 5 progress-billing tickets only. Approved variation orders are shown on their own and are not added into billed, so the same money is not counted twice. A retention checkbox on a progress-billing ticket stays inside that billed total and is also listed separately. The PO is **Complete** only when it has at least one billable ticket and every billable ticket is in Stage 5. Mobilization, material requisition, warranty / backjob, permits and accreditation, budget requests, Step 0, and variation orders do not hold the PO open, and they also cannot mark it complete by themselves. The billing gate stays intact because each PO still needs its billable tickets — normally the progress bills — to reach Stage 5 before the PO reads Complete.

**Contract value (VAT-inclusive, ₱).** Stored once per PO, not on every ticket, at `artifacts/mcps-bizops-hub/public/data/pos/{po number}`. Coordinators and the Managing Director set it from PO Summary. Viewers can read it. Unbilled = contract value + approved variation orders − billed to date. If billed is higher than the contract plus approved variation orders, the summary shows a warning.

**Tickets already in Firestore.** They keep their ids and their stage. Rev. 2 fields are required when a ticket is created. An update to an older ticket is still allowed when those fields are absent. Publish the new `firestore.rules` before using the new fields (see step 6). This update does not publish the rules for you.

## Rev. 3 — SO Number, SLA, downpayment, dry-run archive

The label on the board is now **SO Number** (sales order). The stored field is still `poNumber`, and contract values still live under `pos/`, so tickets already in Firestore do not move.

**Pre-award.** Step 0 and Costing / BOQ do not have an SO yet. Quote No. is required on a new ticket, and again if the type is changed to one of these. An older ticket of that type that has no quote can still be edited and closed; the form shows Quote No. missing and does not block the save. The amount is not used, and the intake list is only Scope Brief / BOQ plus the source email, priority, and owner. Signed agreements, commercial terms, client contacts, and the capacity check are not asked before a quote exists. Both types close with a completion note.

**Amount (VAT-inclusive, ₱).** Every billable type carries an amount: supply, downpayment, progress billing, PMS, repair, and P1. P1 may wait until Stage 5. Variation orders still carry an amount because they change the contract, but they are not themselves the invoice. Budget requests carry the requested peso amount and are not billed on that ticket. Step 0, costing, mobilization, material requisition, warranty / backjob, and permits and accreditation do not.

**Downpayment.** A downpayment ticket is billable. Stage 5 proof is a signed SO/PO, plus RFB, and Accounting's collection is a tick (`dpCollected`) the coordinator sets when Jolly confirms it. Mobilization cannot enter Stage 3 until that downpayment for the same SO Number is collected, or the Managing Director records a waiver with a reason. A coordinator cannot set the waiver. The waiver is refused while Credit Hold Flag (overdue clients) is ticked on that ticket or on another live ticket for the same SO Number. The board writes `dpCollectedForSo` on the SO document when collection is ticked, and only if that downpayment ticket is already collected for the same SO Number. A coordinator cannot set the flag by itself. Mobilization cannot be created in Stage 3 or later, and cannot move past Stage 2 (including a jump to Stage 5, or from Blocked to Stage 5), unless that flag is true or an admin waiver with a reason is on the ticket. A credit hold on the ticket or on the SO document blocks both the waiver and the advance. The SO document is read once, and only after the writer is confirmed as an admin when the waiver is new. `poDocId` must be the SO number with slashes written as `~`, so a ticket cannot point at another SO's downpayment flag. A coordinator cannot change `ticketType`, and cannot change the SO number or `poDocId` once the ticket leaves Stage 2. The check runs only on the mobilization path so other closes stay inside Firestore's expression budget. Progress billing may record DP recouped. Billed to date is Stage 5 downpayment + progress billing + supply + PMS + repair + P1, minus DP recouped, so the deposit is not counted twice.

**SLA.** The clock starts when the ticket enters Stage 2, pauses for the whole of Stage 4, and stops when it enters Stage 3. P1 is 4 hours, 24/7. P2 is 24 hours, 24/7. P3 is 3 business days, Monday to Friday, Asia/Manila, with no holiday calendar. At 75% the card is amber (Due soon). At 100% it is red (SLA breached). While blocked, the board shows the existing 48-hour escalation instead of the SLA. Older Stage 2 tickets with no accepted time use the last update and are marked est.

**Dry-run.** A ticket can be marked test only when it is created. Nobody can flip that flag later. Clear dry-run is Managing Director only: it downloads a JSON backup of the test tickets, asks for the word CLEAR, then archives those tickets. Archive is allowed only on test tickets and only by an admin. Archived tickets leave the board and the SO totals. Live tickets are never archived by that button.
