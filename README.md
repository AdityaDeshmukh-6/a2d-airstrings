# A2D AirStrings

A browser-based virtual string instrument using MediaPipe hand tracking and Web Audio. Camera frames are processed in the browser; no backend or microphone access is required.

## Run locally on Windows
1. Extract the ZIP, then open the extracted folder in VS Code.
2. Open a terminal in that folder.
3. Run `py -m http.server 8000` (or `python -m http.server 8000`).
4. Open http://localhost:8000 in Chrome or Edge, enable camera permission, and start playing.
5. Stop the local server with Ctrl+C.

Serve the files over localhost or HTTPS; do not just double-click index.html because camera permissions and model loading can fail from file:// URLs.

## Publish on GitHub Pages
1. Create a public GitHub repository named a2d-airstrings.
2. Upload or commit the contents of this folder to the repository root. Make sure index.html is at the root, along with the mediapipe folder and .nojekyll file.
3. Go to Settings > Pages > Build and deployment, choose Deploy from a branch, select main and /(root), then Save.
4. Wait for the Pages deployment to finish and open its HTTPS URL.

## Play
Pinch your index finger and thumb on both hands, then vary the distance between hands. Release one pinch in Pluck mode to play the note. Sustain and One hand modes are selectable in the controls. You can also use the on-screen touch instrument.

## Third-party component
MediaPipe Hands 0.4.1675469240 is distributed under Apache License 2.0; see mediapipe/LICENSE.txt and mediapipe/NOTICE.txt.
