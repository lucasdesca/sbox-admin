sboxAdmin __VERSION__ for Windows

Start     Double-click sboxAdmin.cmd. A window opens and the panel shows in your browser.
          The first time, the window gives a setup code: enter it to create your account.

Stop      Press Ctrl+C in the sboxAdmin window: servers are stopped cleanly. Closing the
          window also stops them, without waiting for a clean stop.

Update    The panel shows an "Update now" button when a newer version is out.
          By hand: stop sboxAdmin, delete the "app" and "node" folders, then unpack the
          new release here. Your servers, users and settings are in "data" and "servers":
          keep them.

Remove    Turn off "Start with Windows" in the panel's settings, stop sboxAdmin, then
          delete this folder.

Lost password: open a terminal in this folder and run  sboxAdmin.cmd new-code

Keep this folder in a short path without special characters, such as C:\sboxAdmin.
It runs with your Windows account and needs no administrator rights.

https://github.com/lucasdesca/sbox-admin
