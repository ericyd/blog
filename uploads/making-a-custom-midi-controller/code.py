# Full 2-octave MIDI keyboard for the Adafruit KB2040 (CircuitPython).
#
# 25 note keys (C to C, 2 octaves) + 2 octave keys, wired as a
# 4-row x 8-column key grid with one diode per key.
# See "wiring/Wiring plan.md" for exactly which key goes where.
#
# Needs the adafruit_midi library folder in CIRCUITPY/lib/.
#
# To install: copy this file to the CIRCUITPY drive as code.py
# (replace the old code.py). It starts at once, and again every time
# the keyboard is plugged in.

import board
import keypad
import usb_midi
import adafruit_midi
from adafruit_midi.note_on import NoteOn
from adafruit_midi.note_off import NoteOff

# ---------------------------------------------------------------------------
# Settings you can change
# ---------------------------------------------------------------------------
LOWEST_NOTE = 48      # MIDI note of the lowest C key at octave 0. 48 = C3.
VELOCITY = 100        # fixed velocity, 1-127 (switches are on/off only)
MIDI_CHANNEL = 1      # 1-16
MIN_OCTAVE = -4       # lowest octave shift (lowest key becomes MIDI note 0)
MAX_OCTAVE = 4        # highest octave shift (top key becomes MIDI note 120)

# ---------------------------------------------------------------------------
# Wiring: 4 row wires and 8 column wires
# ---------------------------------------------------------------------------
ROW_PINS = (board.D2, board.D3, board.D4, board.D5)          # R0..R3
COLUMN_PINS = (board.D6, board.D7, board.D8, board.D9,       # C0..C3
               board.D10, board.SCK, board.MISO, board.MOSI) # C4..C7
# Free for later: A0 (velocity knob), A1 (sustain pedal), A2, A3, TX, RX.

OCT_DOWN = "octave down"
OCT_UP = "octave up"

# What each grid position does. Numbers are semitones above the lowest C.
# None = no key at that position.
#   Row 0 (R0): white keys, octave 1 (C D E F G A B) + front octave key
#   Row 1 (R1): white keys, octave 2 (C D E F G A B) + top C
#   Row 2 (R2): black keys, octave 1 (C# D# F# G# A#) + back octave key
#   Row 3 (R3): black keys, octave 2 (C# D# F# G# A#)
#            C0    C1    C2    C3    C4    C5    C6    C7
KEYMAP = (
    (0,    2,    4,    5,    7,    9,    11,   OCT_DOWN),  # R0
    (12,   14,   16,   17,   19,   21,   23,   24),        # R1
    (1,    3,    None, 6,    8,    10,   None, OCT_UP),    # R2
    (13,   15,   None, 18,   20,   22,   None, None),      # R3
)

# ---------------------------------------------------------------------------

midi = adafruit_midi.MIDI(midi_out=usb_midi.ports[1], out_channel=MIDI_CHANNEL - 1)

# columns_to_anodes=True: each diode's plain end faces the switch/column,
# and its stripe end faces the row wire.
keys = keypad.KeyMatrix(
    row_pins=ROW_PINS,
    column_pins=COLUMN_PINS,
    columns_to_anodes=True,
)

num_columns = len(COLUMN_PINS)
octave = 0
held_notes = {}   # key_number -> MIDI note that was sent when it was pressed

print("MIDI keyboard ready. Octave:", octave)

while True:
    event = keys.events.get()
    if not event:
        continue

    row, column = divmod(event.key_number, num_columns)
    action = KEYMAP[row][column]

    if action is None:
        continue  # no key at this grid position

    if action == OCT_DOWN or action == OCT_UP:
        if event.pressed:
            step = -1 if action == OCT_DOWN else 1
            octave = max(MIN_OCTAVE, min(MAX_OCTAVE, octave + step))
            print("Octave:", octave)
        continue

    if event.pressed:
        note = LOWEST_NOTE + 12 * octave + action
        if 0 <= note <= 127:
            midi.send(NoteOn(note, VELOCITY))
            held_notes[event.key_number] = note
            print("R%d C%d on, note %d" % (row, column, note))
    else:
        # Turn off the note that this key started, even if the octave
        # changed while the key was held. This prevents stuck notes.
        note = held_notes.pop(event.key_number, None)
        if note is not None:
            midi.send(NoteOff(note, 0))
            print("R%d C%d off, note %d" % (row, column, note))
