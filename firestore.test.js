const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_123";
const BOB_UID = "bob_456";
const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  if (testEnv) await testEnv.clearFirestore();
});

test("Unauthenticated user cannot read or write VELVET profile or posts", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauthDb.collection("users").doc(ALICE_UID).get());
  await assertFails(unauthDb.collection("users").doc(ALICE_UID).collection("posts").get());
});

test("Owner can create and update VELVET profile, posts, threads, and character state", async () => {
  const db = testEnv.authenticatedContext(ALICE_UID).firestore();
  const now = new Date(Date.now() - 2000);

  await assertSucceeds(
    db.collection("users").doc(ALICE_UID).set({
      userId: ALICE_UID,
      displayName: "Nova",
      username: "nova_velvet",
      bio: "Rising headline.",
      occupation: "Recording Artist",
      avatarColorHex: "#481B2D",
      coverMood: "Velvet Burgundy",
      followersCount: 1200,
      followingCount: 3,
      reputation: 64,
      hasCompletedOnboarding: true,
      followingIds: ["char_serena", "char_kaelen", "char_mira"],
      createdAt: now,
      updatedAt: now,
    })
  );

  // Reject ghost field
  await assertFails(
    db.collection("users").doc(ALICE_UID).update({
      isAdmin: true,
      updatedAt: new Date(Date.now() - 500),
    })
  );

  await assertSucceeds(
    db.collection("users").doc(ALICE_UID).collection("posts").doc("post_1").set({
      userId: ALICE_UID,
      authorId: "player",
      authorName: "Nova",
      authorHandle: "nova_velvet",
      authorVerified: true,
      content: "Studio session runs late tonight. #Afterhours",
      postType: "TEXT",
      hashtags: ["Afterhours"],
      likesCount: 12,
      likedByMe: false,
      repostsCount: 2,
      repostedByMe: false,
      bookmarkedByMe: false,
      commentsCount: 0,
      pollLabels: [],
      pollVotes: [],
      myPollVoteIndex: -1,
      createdAt: now,
      updatedAt: now,
    })
  );

  await assertSucceeds(
    db.collection("users").doc(ALICE_UID).collection("posts").doc("post_1").update({
      likesCount: 13,
      likedByMe: true,
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // List query allowed for owner
  await assertSucceeds(
    db.collection("users").doc(ALICE_UID).collection("posts").get()
  );
});

test("Cross-user access is denied", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("users").doc(BOB_UID).collection("posts").doc("p1").set({
      userId: BOB_UID,
      authorId: "player",
      authorName: "Bob",
      authorHandle: "bob_v",
      authorVerified: true,
      content: "Private sim post",
      postType: "TEXT",
      hashtags: [],
      likesCount: 0,
      likedByMe: false,
      repostsCount: 0,
      repostedByMe: false,
      bookmarkedByMe: false,
      commentsCount: 0,
      pollLabels: [],
      pollVotes: [],
      myPollVoteIndex: -1,
      createdAt: new Date(Date.now() - 2000),
      updatedAt: new Date(Date.now() - 2000),
    });
  });

  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertFails(aliceDb.collection("users").doc(BOB_UID).collection("posts").get());
  await assertFails(aliceDb.collection("users").doc(BOB_UID).collection("posts").doc("p1").delete());
});
