# .bash_profile

# Get the aliases and functions
if [ -f ~/.bashrc ]; then
        . ~/.bashrc
fi

# User specific environment and startup programs
clear

echo "Welcome back to the overlord server - $USER!"
cowsay -f bud-frogs "Remember to be using the up/down arrow to review all commands - and tab to autocomplete whenever you can. Using more, less, head, or tail can be really useful looking at really long files."

read -p "Press Enter to continue" </dev/tty

echo "Full instructions for each challenge can be found at /home/instructions.txt"


