# .bash_profile

# Get the aliases and functions
if [ -f ~/.bashrc ]; then
        . ~/.bashrc
fi

# User specific environment and startup programs
clear

echo "Welcome back to the overlord server - $USER!"
cowsay -f bunny "you could also look at /etc/selinux/config for this one.

BTW - Linux is a true multi-user operating system - The _who_ or _w_ commands will show you who else is logged on to the server right now. If mesg is turned on you could message them via _wall_ or _mesg_ "


read -p "Press Enter to continue" </dev/tty

echo "Full instructions for each challenge can be found at /home/instructions.txt"


