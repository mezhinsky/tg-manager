import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions";
import { Api } from "telegram/tl";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";
import "dotenv/config";

// Configuration
const API_ID = parseInt(process.env.API_ID || "0");
const API_HASH = process.env.API_HASH || "";
const TARGET_CHANNEL = process.env.TARGET_CHANNEL || ""; // Your channel
const DOWNLOAD_DIR = process.env.DOWNLOAD_DIR || "./downloads";
const SESSION_FILE = "./.session";

// Upload delay to avoid flood limits (in milliseconds)
const UPLOAD_DELAY = parseInt(process.env.UPLOAD_DELAY || "2000");

interface MetadataEntry {
  messageIds: number[];
  groupId: string;
  date: string;
  text: string;
  files: Array<{
    type: string;
    filename: string;
    size: number;
    messageId: number;
  }>;
}

function loadSession(): string {
  try {
    if (fs.existsSync(SESSION_FILE)) {
      return fs.readFileSync(SESSION_FILE, "utf-8").trim();
    }
  } catch {
    // ignore
  }
  return "";
}

function saveSession(session: string): void {
  fs.writeFileSync(SESSION_FILE, session);
}

function createReadlineInterface(): readline.Interface {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
}

async function prompt(question: string): Promise<string> {
  const rl = createReadlineInterface();
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function uploadPost(
  client: TelegramClient,
  entity: any,
  post: MetadataEntry,
  downloadDir: string
): Promise<void> {
  const postDir = path.join(downloadDir, post.groupId);

  // Separate photos and other files
  const photos = post.files.filter((f) => f.type === "photo");
  const documents = post.files.filter((f) => f.type !== "photo");

  console.log(`\n[${post.groupId}]`);
  if (post.text) {
    console.log(`  Text: ${post.text.substring(0, 100)}${post.text.length > 100 ? "..." : ""}`);
  }
  console.log(`  Files: ${photos.length} photo(s), ${documents.length} document(s)`);

  try {
    // Upload photos as a media group (album) if there are multiple
    if (photos.length > 0) {
      const photoFiles = photos.map((p) => path.join(postDir, p.filename));

      // Check if all files exist
      const missingFiles = photoFiles.filter((f) => !fs.existsSync(f));
      if (missingFiles.length > 0) {
        console.log(`  ⚠️  Skipping photos: files not found: ${missingFiles.join(", ")}`);
      } else {
        if (photos.length === 1) {
          // Single photo
          await client.sendFile(entity, {
            file: photoFiles[0],
            caption: post.text || undefined,
          });
          console.log(`  ✓ Uploaded 1 photo`);
        } else {
          // Multiple photos as album
          await client.sendFile(entity, {
            file: photoFiles,
            caption: post.text || undefined,
          });
          console.log(`  ✓ Uploaded ${photos.length} photos as album`);
        }

        // Delay to avoid flood
        await sleep(UPLOAD_DELAY);
      }
    }

    // Upload documents one by one
    for (const doc of documents) {
      const docPath = path.join(postDir, doc.filename);

      if (!fs.existsSync(docPath)) {
        console.log(`  ⚠️  Skipping ${doc.filename}: file not found`);
        continue;
      }

      await client.sendFile(entity, {
        file: docPath,
        caption: photos.length === 0 ? post.text || undefined : undefined, // Add text only if no photos
        forceDocument: true,
      });

      console.log(`  ✓ Uploaded document: ${doc.filename}`);

      // Delay to avoid flood
      await sleep(UPLOAD_DELAY);
    }
  } catch (err) {
    console.error(`  ✗ Error uploading post ${post.groupId}:`, err);
  }
}

async function main() {
  // Validate config
  if (!API_ID || !API_HASH) {
    console.error("Error: API_ID and API_HASH are required.");
    console.error("Get them from https://my.telegram.org/apps");
    console.error("Create a .env file based on .env.example");
    process.exit(1);
  }

  if (!TARGET_CHANNEL) {
    console.error("Error: TARGET_CHANNEL is required in .env file");
    console.error("Set it to your channel username (e.g., @mychannel) or ID");
    process.exit(1);
  }

  // Check if metadata exists
  const metadataPath = path.join(DOWNLOAD_DIR, "metadata.json");
  if (!fs.existsSync(metadataPath)) {
    console.error(`Error: metadata.json not found at ${metadataPath}`);
    console.error("Run the downloader first to create metadata.json");
    process.exit(1);
  }

  // Load metadata
  const metadata: MetadataEntry[] = JSON.parse(
    fs.readFileSync(metadataPath, "utf-8")
  );

  console.log(`Loaded ${metadata.length} posts from metadata.json\n`);

  // Initialize client
  const savedSession = loadSession();
  const stringSession = new StringSession(savedSession);

  const client = new TelegramClient(stringSession, API_ID, API_HASH, {
    connectionRetries: 5,
  });

  console.log("Connecting to Telegram...");

  await client.start({
    phoneNumber: async () => await prompt("Enter your phone number: "),
    password: async () => await prompt("Enter your 2FA password (if any): "),
    phoneCode: async () => await prompt("Enter the code you received: "),
    onError: (err) => console.error("Auth error:", err),
  });

  // Save session
  const sessionString = client.session.save() as unknown as string;
  saveSession(sessionString);
  console.log("Logged in successfully!\n");

  // Get target channel entity
  console.log(`Getting channel: ${TARGET_CHANNEL}`);
  let entity;
  try {
    entity = await client.getEntity(TARGET_CHANNEL);
  } catch {
    console.error(`Error: Could not find channel "${TARGET_CHANNEL}"`);
    console.error("Make sure:");
    console.error("  1. You are an admin of this channel");
    console.error("  2. The channel username is correct (e.g., @mychannel)");
    console.error("  3. Or use the channel ID (e.g., -1001234567890)");
    await client.disconnect();
    process.exit(1);
  }

  console.log(`Channel found: ${(entity as any).title || TARGET_CHANNEL}\n`);

  // Ask for confirmation
  const confirm = await prompt(
    `Upload ${metadata.length} posts to "${(entity as any).title || TARGET_CHANNEL}"? (y/n): `
  );

  if (confirm.toLowerCase() !== "y") {
    console.log("Cancelled.");
    await client.disconnect();
    return;
  }

  console.log("\nStarting upload...");
  console.log(`Delay between uploads: ${UPLOAD_DELAY}ms\n`);

  // Upload posts in order (oldest first, same as metadata order)
  let uploaded = 0;
  let failed = 0;

  for (let i = 0; i < metadata.length; i++) {
    const post = metadata[i];
    console.log(`\nProgress: ${i + 1}/${metadata.length}`);

    try {
      await uploadPost(client, entity, post, DOWNLOAD_DIR);
      uploaded++;
    } catch (err) {
      console.error(`Failed to upload post ${post.groupId}:`, err);
      failed++;
    }
  }

  console.log("\n\n========== Summary ==========");
  console.log(`Total posts: ${metadata.length}`);
  console.log(`Uploaded: ${uploaded}`);
  console.log(`Failed: ${failed}`);

  await client.disconnect();
  console.log("\nDone!");
}

main().catch(console.error);
