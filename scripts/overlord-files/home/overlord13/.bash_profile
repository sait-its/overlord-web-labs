# .bash_profile

# Get the aliases and functions
if [ -f ~/.bashrc ]; then
        . ~/.bashrc
fi

# User specific environment and startup programs
clear

echo "Welcome back to the overlord server - $USER!"
cowsay -f llama "Why... is that a cave I see off in the distance?!? I think we're getting close!"

read -p "Press Enter to continue" </dev/tty

echo "Full instructions for each challenge can be found at /home/instructions.txt"

