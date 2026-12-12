# .bash_profile

# Get the aliases and functions
if [ -f ~/.bashrc ]; then
        . ~/.bashrc
fi

# User specific environment and startup programs
clear

echo "Welcome back to the overlord server - $USER!"

cowsay -f vader "May the Force be with you!"
read -p "Press Enter to continue" </dev/tty

echo
echo "Congrats on mastering the CLI!"
echo "You’re officially one accidental rm -rf / away from becoming a legend!"
echo
echo 'Please leave your "calling card" in the form of a file with your name '
echo 'in the "Hall of Victory" folder. If you can make it to the end you '
echo 'should be able to leave a record for future explorers to find...'
