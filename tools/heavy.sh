#!/usr/bin/env bash
# Rechenintensive Befehle (Browser, Blender, große Renderläufe) nacheinander ausführen.
# Es gibt zwei Plätze, weil die Maschine zwei Kerne hat.  Aufruf: tools/heavy.sh <befehl ...>
D=/tmp/wistrike-locks; mkdir -p "$D"
while true; do
  for s in 1 2; do
    exec 9>"$D/slot$s"
    if flock -n 9; then "$@"; r=$?; flock -u 9; exit $r; fi
    exec 9>&-
  done
  sleep 1
done
