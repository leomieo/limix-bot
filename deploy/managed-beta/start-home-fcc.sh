#!/bin/sh
set -eu
gateway_dir="${OMB_DATA_DIR:-${HOME:-/data}/.limixbot}/providers/fcc"
setpriv --reuid=maus --regid=maus --clear-groups env -i \
  PATH=/usr/bin:/bin HOME="$gateway_dir" LD_LIBRARY_PATH=/opt/limix-fcc/lib \
  /opt/limix-fcc/bin/python3 -I /opt/limix-fcc/worker.py "$gateway_dir" &
exec node /app/dist-server/cloud-home-start.js "$@"
