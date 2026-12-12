# .bash_profile

# Get the aliases and functions
if [ -f ~/.bashrc ]; then
        . ~/.bashrc
fi

# User specific environment and startup programs
clear

echo "Welcome back to the overlord server - $USER!"
cowsay -f kitty "hope you spent some time looking at the utility on the last one.... if you want to go back and look, the solution we will require you to dig a little bit more in the usage. Sometimes it's worth it to play around with the man page open to see how things work"

read -p "Press Enter to continue" </dev/tty

echo "Full instructions for each challenge can be found at /home/instructions.txt"

