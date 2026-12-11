package phishing

// referenceDomains are the registrable domains of organisations whose names
// phishing borrows most, checked for lookalikes even when the user has never
// written to them. Against these only the confusion checks run (homoglyphs,
// digit and letter swaps, letter runs like rn for m, the real domain buried in
// another): a typo or the same name under another suffix is too common among
// real, unrelated domains to call out without the user's own mail behind it.
var referenceDomains = []string{
	"microsoft.com", "live.com", "outlook.com", "office.com",
	"apple.com", "icloud.com",
	"google.com", "gmail.com", "youtube.com",
	"paypal.com",
	"amazon.com", "amazon.de", "amazon.co.uk", "amazon.fr", "amazon.it", "amazon.es",
	"amazon.nl", "amazon.ca", "amazon.co.jp", "amazon.com.au", "amazon.in",
	"facebook.com", "instagram.com", "whatsapp.com", "linkedin.com",
	"netflix.com", "spotify.com", "dropbox.com", "docusign.com", "adobe.com",
	"ebay.com", "booking.com", "dhl.com", "dhl.de", "fedex.com", "ups.com",
	"coinbase.com", "binance.com", "steampowered.com", "steamcommunity.com",
}
