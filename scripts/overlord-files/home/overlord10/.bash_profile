# .bash_profile

# Get the aliases and functions
if [ -f ~/.bashrc ]; then
        . ~/.bashrc
fi

# User specific environment and startup programs
clear

echo "Welcome back to the overlord server - $USER!"
cowsay -f flaming-sheep "bit of trivia from the last one - the intention was you should use the "grep" command to find the string, you can often use '/' to search for a string when using vi, or other utilities like 'more'and it will jump to the next instance of the string in the document - so in that case 'cat findme | more' and then use '/' and put in the string you are looking for. This works on man pages too. ...This is a flaming sheep, BTW."

read -p "Press Enter to continue" </dev/tty

echo "Full instructions for each challenge can be found at /home/instructions.txt"

