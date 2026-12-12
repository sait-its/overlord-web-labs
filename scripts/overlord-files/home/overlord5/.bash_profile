# .bash_profile

# Get the aliases and functions
if [ -f ~/.bashrc ]; then
        . ~/.bashrc
fi

# User specific environment and startup programs
clear

echo "Welcome back to the overlord server - $USER!"
cowsay -f cheese "You might want to investigate the -n option for head and tail..."

read -p "Press Enter to continue" </dev/tty
echo 'BTW: if you noodled around trying to figure out how to get overlord4 files (one two three) onto a single line with no spaces, for overlord4, this is what I came up with:
echo $(cat one two three) | tr -d " "
you could open up a terminal and go back and try it...'
echo "Full instructions for each challenge can be found at /home/instructions.txt"


