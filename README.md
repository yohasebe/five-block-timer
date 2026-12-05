# Five Block Timer

Five Block Timer is a web timer for talks, exams, and work sessions. A program has one to four blocks, each with its own name, length, color, and end bell, and an optional Before start countdown leads up to it.

[Open Five Block Timer](https://yohasebe.github.io/five-block-timer/)

![Five Block Timer with the blocks beside the timer](./assets/img/screenshot-1.png)

![Five Block Timer in fullscreen mode](./assets/img/screenshot-2.png)

## Features

- **Before start** countdown to the program's 00:00, which can be turned off
- One to four **program blocks** with their own **names**, **lengths**, and **colors**
- An **end bell** for each block (off or 1 to 4 rings)
- Blocks that can be **dragged to reorder**, **removed**, and **added back**, with **Undo** for the last change
- A **progress bar** whose handles change block lengths by dragging
- **Time left** and **elapsed** displays that can be swapped
- An **overtime** count after the program ends
- **Layouts** for laptop and wide screens, and a single column on phones
- A **fullscreen mode** for presenting
- **Keyboard shortcuts** for starting, stopping, and fullscreen
- **Tooltips** on every control
- Settings **saved in the browser** and restored on the next visit

## Usage

### Setting up

1. Set the length of each block with its time field or its − / + buttons.
2. Name each block and choose its color.
3. Choose the end bell of each block (Off, or 1 to 4 rings). The ▶ button beside it plays the bell.
4. Turn "Before start" on or off with its switch.
5. Drag a block by its grip, or use its arrow buttons, to move it earlier or later. × removes a block, and "Add block" brings a removed block back with its settings.
6. Drag a handle on the progress bar to change block lengths:
   - A handle between two blocks moves time from one to the other.
   - The handles at the start and end of the bar lengthen or shorten "Before start" and the last block.
   - A focused handle also moves with the Left / Right arrow keys (one minute with Shift).
7. "Undo" reverts the last change to the blocks. "Restore defaults" brings back the default blocks and settings.
8. Choose the layout at the top right:
   - "Blocks left" puts the blocks in a column beside the timer.
   - "Blocks below" puts them in a row under the timer.
   - "Auto" uses "Blocks left" on wide windows.

### Running the timer

1. Click "Start" or press the spacebar.
2. Use "Stop", "Resume", and "Reset" while the timer runs.
3. The swap button switches the large digits between time left and elapsed time. The eye button shows or hides the small line under the time.
4. After the last block ends, the timer counts overtime in red until you press "Reset".

The blocks cannot be edited while the timer is running.

### Keyboard shortcuts

- **Spacebar**:
  - When the timer is not running: starts the timer
  - When the timer is running: stops the timer
  - When the timer is stopped: resumes the timer
  - When the timer has finished (counting overtime): resets the timer
- **Enter**: toggles fullscreen mode
- **Up / Down arrows** (in a time field): adjust the time by one second (one minute with Shift)
- **Left / Right arrows** (on a progress bar handle): move the handle by one second (one minute with Shift)
- **Escape**: cancels a drag in progress

The spacebar and Enter shortcuts do not work while focus is on a settings field or a link; those keep their usual behavior.

## Installation

No installation is required. Open [Five Block Timer](https://yohasebe.github.io/five-block-timer/) in a web browser.

## License

This project is open source and available under the [MIT License](LICENSE).

## Credits

- Timer icon: [SVG Repo](https://www.svgrepo.com/svg/407626/timer-clock) (MIT License)
- Bell sound: [Pixabay](https://pixabay.com/sound-effects/bell-98033/) (Pixabay License)
- Beep sound: [Pixabay](https://pixabay.com/sound-effects/start-13691/) (Pixabay License)

## Author

Yoichiro HASEBE [yohasebe@gmail.com]
