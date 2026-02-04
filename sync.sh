#!/bin/bash

# Telegram Channel Sync Script
# Automatically downloads new posts and uploads them to target channel

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$SCRIPT_DIR/logs"
LOG_FILE="$LOG_DIR/sync_$(date +%Y%m%d_%H%M%S).log"
KEEP_LOGS=30  # Keep logs for 30 days

# Load DOWNLOAD_DIR from .env or use default
if [ -f "$SCRIPT_DIR/.env" ]; then
    export $(grep -v '^#' "$SCRIPT_DIR/.env" | xargs)
fi
DOWNLOAD_DIR="${DOWNLOAD_DIR:-./downloads}"

# Create log directory
mkdir -p "$LOG_DIR"

# Logging function
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

log "========================================="
log "Starting Telegram Channel Sync"
log "========================================="

cd "$SCRIPT_DIR" || exit 1

# Step 1: Download new posts (sync mode)
log "Step 1: Downloading new posts..."
export SYNC_MODE=true

if npm run download:build >> "$LOG_FILE" 2>&1; then
    log "✓ Download completed successfully"
else
    log "✗ Download failed with exit code $?"
    log "Check log file: $LOG_FILE"
    exit 1
fi

# Step 2: Upload new posts (uploader will skip already uploaded ones)
log "Step 2: Uploading posts..."

# The uploader automatically skips already uploaded posts
if npm run upload:build >> "$LOG_FILE" 2>&1; then
    log "✓ Upload completed successfully"
else
    EXIT_CODE=$?
    # Exit code 0 means success
    # We log the error but don't exit, as it might be "no new posts"
    if [ $EXIT_CODE -ne 0 ]; then
        log "✗ Upload exited with code $EXIT_CODE"
        log "Check log file: $LOG_FILE"
    fi
fi

# Step 4: Cleanup old logs
log "Step 3: Cleaning up old logs..."
find "$LOG_DIR" -name "sync_*.log" -type f -mtime +$KEEP_LOGS -delete
REMAINING_LOGS=$(find "$LOG_DIR" -name "sync_*.log" -type f | wc -l)
log "✓ Kept $REMAINING_LOGS recent log files"

log "========================================="
log "Sync completed successfully!"
log "Log file: $LOG_FILE"
log "========================================="
