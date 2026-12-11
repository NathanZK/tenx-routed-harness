FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f
WORKDIR /app
# a stand-in test runner: fails until /app/fixed exists
RUN printf '#!/bin/sh\n[ -f /app/fixed ] && { echo "1 passed"; exit 0; }\necho "1 failed"; exit 1\n' > /usr/local/bin/pytest && chmod +x /usr/local/bin/pytest
