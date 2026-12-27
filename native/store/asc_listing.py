#!/usr/bin/env python3
"""
Fills in the App Store page and TestFlight details of Gift Creator from listing.json, through the App Store Connect API.
Run it again after changing listing.json or the screenshots: it updates what is there and replaces the screenshots.

  python3 native/store/asc_listing.py            # everything
  python3 native/store/asc_listing.py --no-shots # text only

Needs: pip install pyjwt cryptography. The API key file ~/Projects/.app_env (3 lines: issuer id, key id, path of
the .p8 file). Personal details are read from the environment, never from the repo:
  SELLER         copyright holder, e.g. your legal name           (needed for the copyright line)
  REVIEW_FIRST, REVIEW_LAST, REVIEW_EMAIL, REVIEW_PHONE (+65 ...) App Review contact, seen only by Apple
  FEEDBACK_EMAIL TestFlight feedback address (default REVIEW_EMAIL)
  DEMO_USER, DEMO_PASSWORD  a demo account for App Review (optional)
Things the API can't do (done once in App Store Connect): create the app record, Pricing and Availability,
App Privacy answers, and choosing the build.
"""
import hashlib, json, os, sys, time, urllib.error, urllib.request

import jwt

HERE = os.path.dirname(os.path.abspath(__file__))
L = json.load(open(os.path.join(HERE, "listing.json")))
API = "https://api.appstoreconnect.apple.com"
ENV = os.path.expanduser(os.environ.get("ASC_ENV", "~/Projects/.app_env"))
ISSUER, KEY_ID, KEY_PATH = [l.strip() for l in open(ENV) if l.strip()][:3]


def token():
    now = int(time.time())
    return jwt.encode({"iss": ISSUER, "iat": now, "exp": now + 1100, "aud": "appstoreconnect-v1"}, open(os.path.expanduser(KEY_PATH)).read(),
                      algorithm="ES256", headers={"kid": KEY_ID, "typ": "JWT"})


def call(method, path, body=None, ok=(200, 201, 204)):
    req = urllib.request.Request(path if path.startswith("http") else API + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            t = r.read()
            return json.loads(t) if t else {}
    except urllib.error.HTTPError as e:
        t = e.read().decode()
        if e.code in ok:
            return {}
        raise SystemExit(f"{method} {path} -> {e.code}\n{t}")


def first(path):
    d = call("GET", path)["data"]
    return d[0] if d else None


def upsert(kind, existing, attrs, rel=None):
    """PATCH existing resource, or POST a new one with relationship rel = (name, type, id)."""
    attrs = {k: v for k, v in attrs.items() if v is not None}
    if existing:
        return call("PATCH", f"/v1/{kind}/{existing['id']}", {"data": {"type": kind, "id": existing["id"], "attributes": attrs}})["data"]
    body = {"data": {"type": kind, "attributes": attrs}}
    if rel:
        body["data"]["relationships"] = {rel[0]: {"data": {"type": rel[1], "id": rel[2]}}}
    return call("POST", f"/v1/{kind}", body)["data"]


def main():
    shots = "--no-shots" not in sys.argv
    env = os.environ.get
    loc = L["locale"]

    app = first(f"/v1/apps?filter[bundleId]={L['bundleId']}")
    if not app:
        raise SystemExit(f"No app with bundle ID {L['bundleId']} yet: create it in App Store Connect (Apps → + → New App) first.")
    app_id = app["id"]
    print("App", app["attributes"]["name"], app_id)

    # App information: name, subtitle, privacy URL, categories, age rating.
    info = next(i for i in call("GET", f"/v1/apps/{app_id}/appInfos")["data"] if i["attributes"].get("appStoreState") != "READY_FOR_SALE")
    il = first(f"/v1/appInfos/{info['id']}/appInfoLocalizations?filter[locale]={loc}")
    upsert("appInfoLocalizations", il, {"name": L["name"], "subtitle": L["subtitle"], "privacyPolicyUrl": L["privacyPolicyUrl"], **({} if il else {"locale": loc})},
           ("appInfo", "appInfos", info["id"]))
    call("PATCH", f"/v1/appInfos/{info['id']}", {"data": {"type": "appInfos", "id": info["id"], "relationships": {
        "primaryCategory": {"data": {"type": "appCategories", "id": L["primaryCategory"]}},
        "secondaryCategory": {"data": {"type": "appCategories", "id": L["secondaryCategory"]}}}}})
    print("App information: name, subtitle, privacy URL, categories")

    # Age rating: nothing objectionable, no user-to-user content, no web browsing, no ads → 4+.
    age = call("GET", f"/v1/appInfos/{info['id']}/ageRatingDeclaration")["data"]
    no = ["advertising", "ageAssurance", "datingAndRelationships", "gambling", "healthOrWellnessTopics", "lootBox", "messagingAndChat", "parentalControls",
          "sharedLocation", "socialMedia", "socialMediaAgeRestricted", "unrestrictedWebAccess", "userGeneratedContent"]
    none = ["alcoholTobaccoOrDrugUseOrReferences", "contests", "gamblingSimulated", "gunsOrOtherWeapons", "medicalOrTreatmentInformation", "profanityOrCrudeHumor",
            "sexualContentGraphicAndNudity", "sexualContentOrNudity", "horrorOrFearThemes", "matureOrSuggestiveThemes", "violenceCartoonOrFantasy",
            "violenceRealisticProlongedGraphicOrSadistic", "violenceRealistic"]
    have = set((age.get("attributes") or {}).keys())
    attrs = {**{k: False for k in no if k in have}, **{k: "NONE" for k in none if k in have}}
    call("PATCH", f"/v1/ageRatingDeclarations/{age['id']}", {"data": {"type": "ageRatingDeclarations", "id": age["id"], "attributes": attrs}})
    print("Age rating: every question answered None / No")

    call("PATCH", f"/v1/apps/{app_id}", {"data": {"type": "apps", "id": app_id, "attributes": {"contentRightsDeclaration": L["contentRights"]}}})

    # Version 1.0: description, keywords, URLs, copyright, review details.
    ver = first(f"/v1/apps/{app_id}/appStoreVersions?filter[platform]=IOS&filter[appStoreState]=PREPARE_FOR_SUBMISSION,DEVELOPER_REJECTED,REJECTED,METADATA_REJECTED")
    if not ver:
        ver = call("POST", "/v1/appStoreVersions", {"data": {"type": "appStoreVersions", "attributes": {"platform": "IOS", "versionString": L["version"]},
                                                              "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})["data"]
    seller = env("SELLER")
    call("PATCH", f"/v1/appStoreVersions/{ver['id']}", {"data": {"type": "appStoreVersions", "id": ver["id"], "attributes": {
        "versionString": L["version"], **({"copyright": L["copyright"].replace("{SELLER}", seller)} if seller else {})}}})
    vl = first(f"/v1/appStoreVersions/{ver['id']}/appStoreVersionLocalizations?filter[locale]={loc}")
    vl = upsert("appStoreVersionLocalizations", vl, {"description": L["description"], "keywords": L["keywords"], "promotionalText": L["promotionalText"],
                                                     "supportUrl": L["supportUrl"], "marketingUrl": L["marketingUrl"], **({} if vl else {"locale": loc})},
                ("appStoreVersion", "appStoreVersions", ver["id"]))
    print(f"Version {L['version']}: description, keywords, promotional text, URLs" + (", copyright" if seller else " (copyright skipped: set SELLER)"))

    demo = bool(env("DEMO_USER"))
    rd = call("GET", f"/v1/appStoreVersions/{ver['id']}/appStoreReviewDetail", ok=(200, 404)).get("data")
    upsert("appStoreReviewDetails", rd, {"contactFirstName": env("REVIEW_FIRST"), "contactLastName": env("REVIEW_LAST"), "contactEmail": env("REVIEW_EMAIL"),
                                         "contactPhone": env("REVIEW_PHONE"), "demoAccountRequired": demo, "demoAccountName": env("DEMO_USER"),
                                         "demoAccountPassword": env("DEMO_PASSWORD"), "notes": L["reviewNotes"]},
           ("appStoreVersion", "appStoreVersions", ver["id"]))
    print("App Review information" + ("" if env("REVIEW_EMAIL") else " (notes only: set REVIEW_* for the contact)"))

    # TestFlight: test information.
    bl = first(f"/v1/betaAppLocalizations?filter[app]={app_id}&filter[locale]={loc}")
    fb = env("FEEDBACK_EMAIL") or env("REVIEW_EMAIL")
    upsert("betaAppLocalizations", bl, {"description": L["beta"]["description"], "feedbackEmail": fb, "privacyPolicyUrl": L["privacyPolicyUrl"],
                                        "marketingUrl": L["marketingUrl"], **({} if bl else {"locale": loc})}, ("app", "apps", app_id))
    bd = call("GET", f"/v1/apps/{app_id}/betaAppReviewDetail")["data"]
    call("PATCH", f"/v1/betaAppReviewDetails/{bd['id']}", {"data": {"type": "betaAppReviewDetails", "id": bd["id"], "attributes": {k: v for k, v in {
        "contactFirstName": env("REVIEW_FIRST"), "contactLastName": env("REVIEW_LAST"), "contactEmail": env("REVIEW_EMAIL"), "contactPhone": env("REVIEW_PHONE"),
        "demoAccountRequired": demo, "demoAccountName": env("DEMO_USER"), "demoAccountPassword": env("DEMO_PASSWORD"), "notes": L["beta"]["whatToTest"]}.items() if v is not None}}})
    print("TestFlight test information")

    if shots:
        for display, files in L["screenshots"].items():
            sets = call("GET", f"/v1/appStoreVersionLocalizations/{vl['id']}/appScreenshotSets?filter[screenshotDisplayType]={display}")["data"]
            sset = sets[0] if sets else call("POST", "/v1/appScreenshotSets", {"data": {"type": "appScreenshotSets", "attributes": {"screenshotDisplayType": display},
                "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": vl["id"]}}}}})["data"]
            for old in call("GET", f"/v1/appScreenshotSets/{sset['id']}/appScreenshots")["data"]:
                call("DELETE", f"/v1/appScreenshots/{old['id']}")
            for f in files:
                data = open(os.path.join(HERE, f), "rb").read()
                shot = call("POST", "/v1/appScreenshots", {"data": {"type": "appScreenshots", "attributes": {"fileName": os.path.basename(f), "fileSize": len(data)},
                    "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": sset["id"]}}}}})["data"]
                for op in shot["attributes"]["uploadOperations"]:
                    part = data[op["offset"]:op["offset"] + op["length"]]
                    req = urllib.request.Request(op["url"], method=op["method"], data=part, headers={h["name"]: h["value"] for h in op["requestHeaders"]})
                    urllib.request.urlopen(req).read()
                call("PATCH", f"/v1/appScreenshots/{shot['id']}", {"data": {"type": "appScreenshots", "id": shot["id"],
                    "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(data).hexdigest()}}})
            print(f"Screenshots {display}: {len(files)}")

    print("\nStill to do in App Store Connect: Pricing and Availability (Free), App Privacy, and (after review prep) the build.")


if __name__ == "__main__":
    main()
