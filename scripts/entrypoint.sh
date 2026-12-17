#!/bin/bash
# ============================================================
# Hytale Server - Entrypoint
# Check/Download server files
# ============================================================
# "[STAGE] <name>" lines are read by the panel to show progress
stage() { echo "[STAGE] $1"; }

stage preparing
echo "[INFO] Checking server files..."

SERVER_JAR="/opt/hytale/server/HytaleServer.jar"
ASSETS_FILE="/opt/hytale/server/Assets.zip"
DOWNLOADER_DIR="/opt/hytale/downloader"
CREDENTIALS_FILE="${DOWNLOADER_DIR}/.hytale-downloader-credentials.json"


# Always fetch the latest official downloader (an outdated one stops working)
update_downloader() {
    DOWNLOADER_BIN="${DOWNLOADER_DIR}/hytale-downloader-linux-amd64"
    TMP_DIR=$(mktemp -d)
    echo "[INFO] Updating Hytale Downloader from official source..."
    if wget -q -O "$TMP_DIR/dl.zip" "https://downloader.hytale.com/hytale-downloader.zip" \
        && unzip -o -q "$TMP_DIR/dl.zip" hytale-downloader-linux-amd64 -d "$TMP_DIR" \
        && [ -s "$TMP_DIR/hytale-downloader-linux-amd64" ]; then
        mv -f "$TMP_DIR/hytale-downloader-linux-amd64" "$DOWNLOADER_BIN"
        chmod +x "$DOWNLOADER_BIN"
        echo "[INFO] Downloader is up to date."
    elif [ -f "$DOWNLOADER_BIN" ]; then
        echo "[WARN] Could not update the downloader, using the existing one."
    else
        echo "[ERROR] Could not download the Hytale Downloader."
    fi
    rm -rf "$TMP_DIR"
}

# Function to run Hytale Downloader
run_downloader() {
    DOWNLOADER_BIN="${DOWNLOADER_DIR}/hytale-downloader-linux-amd64"

    cd "$DOWNLOADER_DIR"
    PATCHLINE=${HYTALE_PATCHLINE:-release}
    echo "[INFO] Using patchline: $PATCHLINE"
    DOWNLOAD_PATH="/opt/hytale/server/game.zip"
    VERSION_FILE="/opt/hytale/server/.hytale-version"
    
    # Loop until download succeeds
    MAX_ATTEMPTS=60
    ATTEMPT=0
    
    while [ ! -f "$DOWNLOAD_PATH" ]; do
        ATTEMPT=$((ATTEMPT + 1))
        
        stage downloading
        # Check if credentials exist
        if [ ! -f "$CREDENTIALS_FILE" ]; then
            stage auth
            echo ""
            echo "╔══════════════════════════════════════════════════════════╗"
            echo "║  AUTHENTICATION REQUIRED                                 ║"
            echo "╚══════════════════════════════════════════════════════════╝"
            echo ""
        fi
        
        
        # Run the downloader: output goes to the console and is kept to detect auth errors.
        # The progress bar redraws itself with \r, which Docker logs never flush: turn it into lines.
        DL_LOG=$(mktemp)
        ./hytale-downloader-linux-amd64 -patchline "$PATCHLINE" -download-path "$DOWNLOAD_PATH" -skip-update-check \
            -credentials-path "$CREDENTIALS_FILE" 2>&1 | stdbuf -oL tr '\r' '\n' | tee "$DL_LOG"
        RESULT=${PIPESTATUS[0]}

        # Expired / revoked credentials: drop them so the next attempt asks for a new login
        if grep -qE 'invalid_grant|refresh token is (malformed|invalid)' "$DL_LOG"; then
            rm -f "$DL_LOG" "$CREDENTIALS_FILE"
            echo "[WARN] Saved Hytale credentials are no longer valid, a new login is required."
            continue
        fi
        rm -f "$DL_LOG"

        if [ $RESULT -eq 0 ] && [ -f "$DOWNLOAD_PATH" ]; then
            echo "[INFO] Download successful!"
            break
        else
            if [ -f "$SERVER_JAR" ] && [ -f "$ASSETS_FILE" ]; then
                echo "[INFO] Files detected! Continuing..."
                return 0
            fi
            if [ $ATTEMPT -ge $MAX_ATTEMPTS ]; then
                echo "[ERROR] Download failed $ATTEMPT times, giving up."
                stage error
                return 1
            fi
            echo "[WARN] Download failed (attempt $ATTEMPT/$MAX_ATTEMPTS), retrying in 30 seconds..."
            sleep 30
        fi
    done
    
    # Extract the downloaded zip
    if [ -f "$DOWNLOAD_PATH" ]; then
        stage extracting
        echo "[INFO] Extracting game files..."
        cd /opt/hytale/server
        
        unzip -o game.zip >/dev/null || true
        
        # Move files to correct locations
        if [ -d "Server" ]; then
            cp -a Server/. . && rm -rf Server
        fi
        
        rm -f game.zip
        echo "[INFO] Extraction complete!"

        cd "$DOWNLOADER_DIR"
        INSTALLED_VER=$(./hytale-downloader-linux-amd64 -patchline "$PATCHLINE" -print-version -skip-update-check \
            -credentials-path "$CREDENTIALS_FILE" 2>/dev/null | tail -n 1)
        if [ -n "$INSTALLED_VER" ]; then
            echo "$INSTALLED_VER" > "$VERSION_FILE"
            echo "[INFO] Saved version $INSTALLED_VER to $VERSION_FILE"
        fi

    fi

    return 0
}

# Refresh the downloader on every start (also used by the panel for version checks)
update_downloader

# Check if files exist
if [ -f "$SERVER_JAR" ] && [ -f "$ASSETS_FILE" ]; then
    echo "[INFO] Server files found!"
# Use official Hytale Downloader
else
    echo "[INFO] Using official Hytale Downloader..."
    run_downloader
fi

# ============================================================
# Final check
# ============================================================
if [ ! -f "$SERVER_JAR" ] || [ ! -f "$ASSETS_FILE" ]; then
    stage error
    echo "[ERROR] Server files still missing!"
    echo "[ERROR] Expected: $SERVER_JAR"
    echo "[ERROR] Expected: $ASSETS_FILE"
    echo ""
    echo "Contents of /opt/hytale/server/:"
    ls -la /opt/hytale/server/ || true
    exit 1
fi

echo "[INFO] Server files verified!"


# ============================================================
# Start server
# ============================================================
stage starting
echo "[INFO] Starting Hytale Server..."
echo ""
exec /opt/hytale/start-server.sh
