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
const CHANNEL = process.env.CHANNEL || "";
const DOWNLOAD_DIR = process.env.DOWNLOAD_DIR || "./downloads";
const SESSION_FILE = "./.session";

// Performance settings
const PARALLEL_DOWNLOADS = parseInt(process.env.PARALLEL_DOWNLOADS || "5");

// Filter settings
const SKIP_PHOTO_ONLY_POSTS = process.env.SKIP_PHOTO_ONLY_POSTS === "true";

// Sync settings
const SYNC_MODE = process.env.SYNC_MODE === "true";

interface MediaFile {
  type: "photo" | "document" | "video" | "audio" | "sticker" | "animation";
  filename: string;
  size: number;
  messageId: number;
}

interface PostGroup {
  groupId: string; // "post_<messageId>" or "group_<groupedId>"
  messageIds: number[];
  date: Date;
  text: string;
  files: MediaFile[];
  folderName: string;
}

interface DownloadTask {
  message: Api.Message;
  index: number;
  filename: string;
  size: number;
  folderName: string; // Folder to save file in
}

interface DownloadProgress {
  [key: number]: {
    filename: string;
    percent: number;
    status: "downloading" | "done" | "error" | "skipped";
  };
}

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

const progress: DownloadProgress = {};
let totalFiles = 0;
let completedFiles = 0;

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

function loadExistingMetadata(downloadDir: string): {
  metadata: MetadataEntry[];
  lastMessageId: number;
} {
  const metadataPath = path.join(downloadDir, "metadata.json");

  if (!fs.existsSync(metadataPath)) {
    return { metadata: [], lastMessageId: 0 };
  }

  try {
    const content = fs.readFileSync(metadataPath, "utf-8");
    const metadata: MetadataEntry[] = JSON.parse(content);

    // Find the highest message ID from existing metadata
    let lastMessageId = 0;
    for (const entry of metadata) {
      for (const msgId of entry.messageIds) {
        if (msgId > lastMessageId) {
          lastMessageId = msgId;
        }
      }
    }

    return { metadata, lastMessageId };
  } catch (err) {
    console.warn("Warning: Could not read existing metadata.json, starting fresh");
    return { metadata: [], lastMessageId: 0 };
  }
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

function sanitizeFilename(filename: string): string {
  return filename.replace(/[<>:"/\\|?*]/g, "_").slice(0, 200);
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function renderProgress(): void {
  // Clear previous lines and render current progress
  const lines: string[] = [];
  const activeDownloads = Object.entries(progress)
    .filter(([_, p]) => p.status === "downloading")
    .slice(0, PARALLEL_DOWNLOADS);

  lines.push(
    `\n[${completedFiles}/${totalFiles}] Downloading with ${PARALLEL_DOWNLOADS} parallel connections...\n`
  );

  for (const [idx, p] of activeDownloads) {
    const bar = createProgressBar(p.percent, 30);
    const name = p.filename.length > 40 ? p.filename.slice(0, 37) + "..." : p.filename.padEnd(40);
    lines.push(`  ${name} ${bar} ${p.percent.toFixed(0)}%`);
  }

  // Move cursor up and clear
  process.stdout.write("\x1B[" + (PARALLEL_DOWNLOADS + 3) + "A");
  process.stdout.write("\x1B[0J");
  process.stdout.write(lines.join("\n") + "\n");
}

function createProgressBar(percent: number, width: number): string {
  const filled = Math.round((percent / 100) * width);
  const empty = width - filled;
  return "[" + "█".repeat(filled) + "░".repeat(empty) + "]";
}

async function getMediaInfo(
  message: Api.Message
): Promise<{ type: MediaFile["type"]; filename: string; size: number } | null> {
  const media = message.media;
  if (!media) return null;

  if (media instanceof Api.MessageMediaPhoto) {
    return {
      type: "photo",
      filename: `photo_${message.id}.jpg`,
      size: 0,
    };
  }

  if (media instanceof Api.MessageMediaDocument) {
    const doc = media.document;
    if (!(doc instanceof Api.Document)) return null;

    let filename = `file_${message.id}`;
    let type: MediaFile["type"] = "document";

    for (const attr of doc.attributes) {
      if (attr instanceof Api.DocumentAttributeFilename) {
        filename = attr.fileName;
        break;
      }
      if (attr instanceof Api.DocumentAttributeVideo) {
        filename = `video_${message.id}.mp4`;
        type = "video";
      }
      if (attr instanceof Api.DocumentAttributeAudio) {
        filename = attr.title
          ? `${attr.title}.${attr.voice ? "ogg" : "mp3"}`
          : `audio_${message.id}.mp3`;
        type = "audio";
      }
      if (attr instanceof Api.DocumentAttributeSticker) {
        // Skip stickers
        return null;
      }
      if (attr instanceof Api.DocumentAttributeAnimated) {
        filename = `animation_${message.id}.gif`;
        type = "animation";
      }
    }

    // Convert BigInteger to number safely
    let fileSize = 0;
    try {
      fileSize = typeof doc.size === "number"
        ? doc.size
        : parseInt(doc.size.toString(), 10);
    } catch {
      fileSize = 0;
    }

    return {
      type,
      filename: sanitizeFilename(filename),
      size: fileSize,
    };
  }

  return null;
}

async function downloadFile(
  client: TelegramClient,
  task: DownloadTask,
  downloadDir: string
): Promise<"downloaded" | "skipped" | "failed"> {
  const postDir = path.join(downloadDir, task.folderName);

  // Create post directory if it doesn't exist
  if (!fs.existsSync(postDir)) {
    fs.mkdirSync(postDir, { recursive: true });
  }

  const filePath = path.join(postDir, task.filename);

  // Initialize progress
  progress[task.index] = {
    filename: task.filename,
    percent: 0,
    status: "downloading",
  };

  // Skip if file already exists with same size
  if (fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    if (task.size > 0 && stat.size === task.size) {
      progress[task.index].status = "skipped";
      progress[task.index].percent = 100;
      completedFiles++;
      delete progress[task.index];
      return "skipped";
    }
  }

  try {
    const buffer = await client.downloadMedia(task.message, {
      progressCallback: (downloaded, total) => {
        if (total && progress[task.index]) {
          progress[task.index].percent =
            (Number(downloaded) / Number(total)) * 100;
          renderProgress();
        }
      },
    });

    if (buffer) {
      fs.writeFileSync(filePath, buffer);
      progress[task.index].status = "done";
      completedFiles++;
      delete progress[task.index];
      return "downloaded";
    }
  } catch (err) {
    progress[task.index].status = "error";
    delete progress[task.index];
    console.error(`\nError downloading ${task.filename}:`, err);
  }

  completedFiles++;
  return "failed";
}

async function downloadWithWorkers(
  client: TelegramClient,
  tasks: DownloadTask[],
  downloadDir: string,
  workers: number
): Promise<{ downloaded: number; skipped: number; failed: number }> {
  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  // Create a queue
  const queue = [...tasks];
  const activeWorkers: Promise<void>[] = [];

  // Print initial empty lines for progress display
  console.log("\n".repeat(workers + 2));

  const worker = async () => {
    while (queue.length > 0) {
      const task = queue.shift();
      if (!task) break;

      const result = await downloadFile(client, task, downloadDir);
      if (result === "downloaded") downloaded++;
      else if (result === "skipped") skipped++;
      else failed++;
    }
  };

  // Start workers
  for (let i = 0; i < workers; i++) {
    activeWorkers.push(worker());
  }

  await Promise.all(activeWorkers);

  return { downloaded, skipped, failed };
}

async function main() {
  // Validate config
  if (!API_ID || !API_HASH) {
    console.error("Error: API_ID and API_HASH are required.");
    console.error("Get them from https://my.telegram.org/apps");
    console.error("Create a .env file based on .env.example");
    process.exit(1);
  }

  if (!CHANNEL) {
    console.error("Error: CHANNEL is required in .env file");
    process.exit(1);
  }

  // Create download directory
  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  }

  // Initialize client with optimized settings
  const savedSession = loadSession();
  const stringSession = new StringSession(savedSession);

  const client = new TelegramClient(stringSession, API_ID, API_HASH, {
    connectionRetries: 5,
    useWSS: false, // TCP is faster
    requestRetries: 3,
  });

  console.log("Connecting to Telegram...");
  console.log(`Settings: ${PARALLEL_DOWNLOADS} parallel downloads\n`);

  await client.start({
    phoneNumber: async () => await prompt("Enter your phone number: "),
    password: async () => await prompt("Enter your 2FA password (if any): "),
    phoneCode: async () => await prompt("Enter the code you received: "),
    onError: (err) => console.error("Auth error:", err),
  });

  // Save session for future use
  const sessionString = client.session.save() as unknown as string;
  saveSession(sessionString);
  console.log("Logged in successfully!\n");

  // Get channel entity
  console.log(`Getting channel: ${CHANNEL}`);
  let entity;
  try {
    entity = await client.getEntity(CHANNEL);
  } catch {
    console.error(`Error: Could not find channel "${CHANNEL}"`);
    console.error("Make sure you have access to this channel.");
    await client.disconnect();
    process.exit(1);
  }

  console.log(`Channel found: ${(entity as any).title || CHANNEL}\n`);

  // Load existing metadata if in sync mode
  let existingMetadata: MetadataEntry[] = [];
  let lastMessageId = 0;
  let existingGroupIds = new Set<string>();

  if (SYNC_MODE) {
    const loaded = loadExistingMetadata(DOWNLOAD_DIR);
    existingMetadata = loaded.metadata;
    lastMessageId = loaded.lastMessageId;
    existingGroupIds = new Set(existingMetadata.map((e) => e.groupId));

    if (lastMessageId > 0) {
      console.log(`📁 Sync mode: Found existing metadata with ${existingMetadata.length} posts`);
      console.log(`📌 Last message ID: ${lastMessageId}`);
      console.log(`🔄 Scanning for new messages...\n`);
    } else {
      console.log(`📁 Sync mode: No existing metadata found, downloading all\n`);
    }
  } else {
    console.log("Scanning channel for files...\n");
  }

  // Collect all messages with media and group them
  const postGroups = new Map<string, PostGroup>();
  let offsetId = 0;
  const limit = 100;
  let totalMediaCount = 0;
  let scannedCount = 0;

  while (true) {
    const messages = await client.getMessages(entity, {
      limit,
      offsetId,
      minId: SYNC_MODE ? lastMessageId : undefined,
    });

    if (messages.length === 0) break;
    scannedCount += messages.length;

    for (const msg of messages) {
      if (msg.media) {
        const mediaInfo = await getMediaInfo(msg);
        if (mediaInfo) {
          totalMediaCount++;

          // Determine group ID
          const groupId = msg.groupedId
            ? `group_${msg.groupedId.toString()}`
            : `post_${msg.id}`;

          // Get or create post group
          let postGroup = postGroups.get(groupId);
          if (!postGroup) {
            postGroup = {
              groupId,
              messageIds: [],
              date: new Date(msg.date * 1000),
              text: msg.message || "",
              files: [],
              folderName: groupId,
            };
            postGroups.set(groupId, postGroup);
          }

          // Add message ID if not already in the list
          if (!postGroup.messageIds.includes(msg.id)) {
            postGroup.messageIds.push(msg.id);
          }

          // Add file to post group
          postGroup.files.push({
            type: mediaInfo.type,
            filename: mediaInfo.filename,
            size: mediaInfo.size,
            messageId: msg.id,
          });

          // Update text if current message has text and post group doesn't
          if (msg.message && !postGroup.text) {
            postGroup.text = msg.message;
          }
        }
      }
    }

    offsetId = messages[messages.length - 1].id;
    process.stdout.write(
      `\r  Scanned ${scannedCount} messages... Found ${totalMediaCount} new files in ${postGroups.size} new posts`
    );
  }

  console.log(
    `\n\n${SYNC_MODE ? "📊 New content: " : ""}Found ${totalMediaCount} files in ${postGroups.size} posts.\n`
  );

  if (totalMediaCount === 0) {
    if (SYNC_MODE) {
      console.log("✅ Channel is up to date! No new files to download.");
    } else {
      console.log("No files found in this channel.");
    }
    await client.disconnect();
    return;
  }

  // Filter out photo-only posts if requested
  let filteredPostGroups = Array.from(postGroups.values());
  if (SKIP_PHOTO_ONLY_POSTS) {
    const originalCount = filteredPostGroups.length;
    filteredPostGroups = filteredPostGroups.filter((group) =>
      group.files.some((f) => f.type !== "photo")
    );
    const skippedCount = originalCount - filteredPostGroups.length;
    if (skippedCount > 0) {
      console.log(
        `Skipped ${skippedCount} photo-only posts (SKIP_PHOTO_ONLY_POSTS=true)\n`
      );
    }
  }

  if (filteredPostGroups.length === 0) {
    console.log("No files to download after filtering.");
    await client.disconnect();
    return;
  }

  // Create metadata file BEFORE downloading
  const newMetadata: MetadataEntry[] = filteredPostGroups
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .map((group) => ({
      messageIds: group.messageIds.sort((a, b) => a - b),
      groupId: group.groupId,
      date: group.date.toISOString(),
      text: group.text,
      files: group.files.map((f) => ({
        type: f.type,
        filename: f.filename,
        size: f.size,
        messageId: f.messageId,
      })),
    }));

  // Merge with existing metadata if in sync mode
  let metadata: MetadataEntry[];
  if (SYNC_MODE && existingMetadata.length > 0) {
    // Combine existing and new metadata, sort by date
    metadata = [...existingMetadata, ...newMetadata].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
    console.log(
      `📝 Merged metadata: ${existingMetadata.length} existing + ${newMetadata.length} new = ${metadata.length} total posts\n`
    );
  } else {
    metadata = newMetadata;
  }

  const metadataPath = path.join(DOWNLOAD_DIR, "metadata.json");
  fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2), "utf-8");
  console.log(`Metadata saved to: ${metadataPath}\n`);

  // Create download tasks from post groups
  const tasks: DownloadTask[] = [];
  const messages = new Map<number, Api.Message>();
  let taskIndex = 0;

  // Collect all messages again to create download tasks
  offsetId = 0;
  while (true) {
    const msgs = await client.getMessages(entity, {
      limit,
      offsetId,
      minId: SYNC_MODE ? lastMessageId : undefined,
    });

    if (msgs.length === 0) break;

    for (const msg of msgs) {
      if (msg.media) {
        messages.set(msg.id, msg);
      }
    }

    offsetId = msgs[msgs.length - 1].id;
  }

  // Create download tasks
  for (const postGroup of filteredPostGroups) {
    for (const file of postGroup.files) {
      const msg = messages.get(file.messageId);
      if (msg) {
        tasks.push({
          message: msg,
          index: taskIndex++,
          filename: file.filename,
          size: file.size,
          folderName: postGroup.folderName,
        });
      }
    }
  }

  // Calculate statistics by file type
  const stats = {
    photo: { count: 0, size: 0 },
    video: { count: 0, size: 0 },
    document: { count: 0, size: 0 },
    audio: { count: 0, size: 0 },
    other: { count: 0, size: 0 },
  };

  // Average photo size estimation (in bytes)
  const AVG_PHOTO_SIZE = 1.5 * 1024 * 1024; // 1.5 MB per photo

  // Debug: check if sizes are being read correctly
  let debugSampleSizes = [];
  for (const task of tasks.slice(0, 5)) {
    debugSampleSizes.push(`${task.filename}: ${task.size} bytes (${formatBytes(task.size)})`);
  }
  if (debugSampleSizes.length > 0) {
    console.log("Sample file sizes (first 5):");
    debugSampleSizes.forEach(s => console.log(`  ${s}`));
    console.log();
  }

  for (const task of tasks) {
    const fileType = task.filename.startsWith("photo_")
      ? "photo"
      : task.filename.startsWith("video_")
      ? "video"
      : task.filename.startsWith("audio_")
      ? "audio"
      : task.filename.match(/\.(mp4|avi|mkv|mov)$/i)
      ? "video"
      : task.filename.match(/\.(mp3|ogg|wav|m4a)$/i)
      ? "audio"
      : "document";

    if (stats[fileType]) {
      stats[fileType].count++;
      stats[fileType].size += task.size;
    } else {
      stats.other.count++;
      stats.other.size += task.size;
    }
  }

  // Add estimated size for photos
  const estimatedPhotoSize = stats.photo.count * AVG_PHOTO_SIZE;
  const totalKnownSize = tasks.reduce((acc, t) => acc + t.size, 0);
  const totalEstimatedSize = totalKnownSize + estimatedPhotoSize;

  // Display statistics
  console.log("========== Download Statistics ==========");
  if (stats.photo.count > 0) {
    console.log(
      `Photos:     ${stats.photo.count.toString().padStart(4)} files  ~${formatBytes(estimatedPhotoSize)} (estimated)`
    );
  }
  if (stats.video.count > 0) {
    console.log(
      `Videos:     ${stats.video.count.toString().padStart(4)} files   ${formatBytes(stats.video.size)}`
    );
  }
  if (stats.document.count > 0) {
    console.log(
      `Documents:  ${stats.document.count.toString().padStart(4)} files   ${formatBytes(stats.document.size)}`
    );
  }
  if (stats.audio.count > 0) {
    console.log(
      `Audio:      ${stats.audio.count.toString().padStart(4)} files   ${formatBytes(stats.audio.size)}`
    );
  }
  if (stats.other.count > 0) {
    console.log(
      `Other:      ${stats.other.count.toString().padStart(4)} files   ${formatBytes(stats.other.size)}`
    );
  }
  console.log("-----------------------------------------");
  console.log(
    `Total:      ${tasks.length.toString().padStart(4)} files  ~${formatBytes(totalEstimatedSize)}`
  );

  // Check available disk space
  try {
    const diskStats = fs.statfsSync(DOWNLOAD_DIR.startsWith("/") ? DOWNLOAD_DIR : process.cwd());
    const availableSpace = diskStats.bavail * diskStats.bsize;
    console.log(`Available:                    ${formatBytes(availableSpace)}`);

    if (availableSpace < totalEstimatedSize) {
      console.log(
        `\n⚠️  WARNING: Not enough disk space! Need ~${formatBytes(totalEstimatedSize - availableSpace)} more.`
      );
    } else {
      const spaceAfter = availableSpace - totalEstimatedSize;
      console.log(
        `After download:               ${formatBytes(spaceAfter)} free`
      );
    }
  } catch (err) {
    // Disk space check failed, continue anyway
  }

  console.log("=========================================\n");

  // Ask for confirmation
  const confirm = await prompt(
    `Download all ${tasks.length} files from ${filteredPostGroups.length} posts? (y/n): `
  );
  if (confirm.toLowerCase() !== "y") {
    console.log("Cancelled.");
    await client.disconnect();
    return;
  }

  // Download files (oldest first)
  tasks.reverse();
  totalFiles = tasks.length;

  const startTime = Date.now();
  const results = await downloadWithWorkers(
    client,
    tasks,
    DOWNLOAD_DIR,
    PARALLEL_DOWNLOADS
  );
  const elapsed = (Date.now() - startTime) / 1000;

  console.log("\n\n========== Summary ==========");
  console.log(`Total posts: ${filteredPostGroups.length}`);
  console.log(`Total files: ${tasks.length}`);
  console.log(`Downloaded: ${results.downloaded}`);
  console.log(`Skipped (already exists): ${results.skipped}`);
  console.log(`Failed: ${results.failed}`);
  console.log(`Time: ${elapsed.toFixed(1)}s`);
  if (elapsed > 0) {
    const avgSpeed = (totalKnownSize + estimatedPhotoSize) / elapsed;
    console.log(`Avg speed: ~${formatBytes(avgSpeed)}/s`);
  }
  console.log(`Location: ${path.resolve(DOWNLOAD_DIR)}`);
  console.log(`Metadata: ${path.resolve(metadataPath)}`);

  await client.disconnect();
  console.log("\nDone!");
}

main().catch(console.error);
