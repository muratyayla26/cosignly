# Cosignly pilot guide

Thanks for trying Cosignly. In this pilot, a small group sets up a shared vault on the Stellar **test network** and approves payments together. Test network money has no value; no real money is used.

For a detailed walkthrough, see the [user guide](user-guide.en.md).

## Groups and roles

Each group has one **vault owner** and a few **signers**. The vault owner is one of the signers. The rule is chosen to fit the group size, such as "2 of 3" or "3 of 4". You'll be told your group and your vault owner separately.

## 1. Install (everyone)

- **iPhone:** install **TestFlight** from the App Store, then open the [TestFlight invite link](https://testflight.apple.com/join/H5MTdC8E) on your phone and tap **Accept** and **Install**.
- **Android:** open the [Android download page](https://expo.dev/accounts/muratyayla26/projects/cosignly/builds/553d06e3-02f4-4922-b979-0e6c5edf5435) on your phone, tap **Install**, then download and install the APK. If your phone asks, allow installs from your browser.
- Your phone needs Face ID or a fingerprint set up.

## 2. Key and address (everyone)

1. Open Cosignly, tap **Create a signer key** and confirm with Face ID or your fingerprint.
2. When asked about notifications, **allow** them. Approval requests arrive as notifications.
3. Open **Settings** and copy your address (it starts with `G`) to send to the vault owner, or show your QR code.

## 3. Set up the vault (vault owner only)

1. On the home screen, tap **Create a vault** and give it a name.
2. Add everyone's address in your group (**Scan QR** or paste).
3. Pick the rule, then tap **Review** and **Create vault**.

Other signers: the vault shows up on your home screen within a few seconds. If it doesn't, pull down to refresh.

## 4. Propose and approve a payment

1. **One person** opens the vault and proposes a small XLM payment with **Propose payment** (for example 10 XLM). If you have your own test network address that can receive payments, use it as the recipient; otherwise use this sample account set up for the pilot:
   `GBZID3O6LXY5TYQ55M2AEISWFZYPTPUM4H3IXAOWO5EUC55EPSRYKHCD`
   (Signer addresses can't receive payments because they aren't accounts on the network yet; the app tells you so.)
2. **The others** tap the notification, review the payment and tap **Approve**.
3. Once there are enough approvals, the payment is sent automatically and everyone gets a "Payment sent" notification.

If you have time, also try:
- Swap roles and propose a second payment.
- Send the approval link to someone in a message with **Share signing link**.
- Leave a proposal without approvals and see how it looks on the vault screen.
- Try the dark theme in **Settings → Appearance**.

## 5. Feedback (everyone)

When you're done, fill in the **feedback form** (about 5 minutes): https://forms.gle/vCiWzL69MxcGx4168 Anything you got stuck on, didn't understand or liked helps. If you see a bug, please take a screenshot if you can.

## Good to know

- Your key is stored only on your phone and protected by Face ID or your fingerprint. It is never sent to Cosignly.
- This is a test version. The test network is reset from time to time and vaults may be deleted; that isn't a bug.
- Deleting the app may delete your key too. Please keep the app installed during the pilot.
