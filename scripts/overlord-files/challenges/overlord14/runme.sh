#!/bin/bash

#Okay, you can read this file but not run it - we're back to scripts... sooner or later we're going to get you to build one, so you might want to look at this one...
#Again we start with the "shebang" - any line that starts with a "#" is a comment and won't execute as part of the script
#you COULD follow this through and run all the commands yourself to figure out the password... but it is intentionally pretty convuluted and it would be super time consuming.

#Or you could just run it.

#For now, I'd suggest you read through the script and you can see some implementations of commands and statements in a script.

#The real point of this level (beyond giving you a little more familiarity with the contents of a shell script) is to take a look at the "sudo" command - this allows an admin to let people run admin level commands without logging in as root - it is admittedly a bit of a pain to use sudo all the time, but in industry it is safer.

#The /etc/sudoers file is the file we can use to let regular users execute specific programs or commands. Or manage the system from regular accounts.

#To declare a variable you use an "=" sign, and to call the contents of the variable back, you put a "$" sign in front of the variable like
P1=5BO
echo "the first part of the password is $P1"


#The echo statement will output the text following it onto the screen...

#We can use an echo statement to prompt the user for info, and capture the input into a variable using "read":

echo "what is your favourite colour?"
read COLOUR
echo "Your favourite coulour is $COLOUR, which is nice, but that isn't really part of the password"

#We can also put the output of a command into a variable, but in this case we have to use a "grave quote" (left of the 1 on your keyboard) rather than a single or double quote

P2=`cat file12`
echo "password so far is..."
PFIN=$P1$P2

echo $PFIN

echo "====NOW we'll just start pulling the right data out of the files in the challenges folder to paste together a password using some of the commands we've used so far===="
echo "have a look at the script to see some different techniques"
echo "this is how you can pause a script simply using the "read" command, press enter to continue"
read HANGON
#===================================================

P4=`cat file7`

P5=`cut file13 -c 6-10`

P8=`sort file18 | uniq -u`



P7=117A

P9=`cat /challenges/data/P9`
P8=B997
P6=63E6

#P3=`cut -d':' -f'3,7' file20 --output-delimiter="" --only-delimited`
P3=E738
PLAST=PLAST=`echo 'the last part is 8693'`

PLASTLEN=${#PLAST}
TRUNCATE=23

P10=${PLAST:0-$((PLASTLEN-TRUNCATE))}
echo $PLAST
PFIN=$P1$P2$P3$P4$P5$P6$P7$P8$P9$P10
echo "our finished password is..."
HANGON=`read -p "you know what to do..."`

echo "==here are the bits=="
echo "so it starts with ... $P1"
echo "and then some ... $P2"

echo 'and a little'
echo $P3
echo $P4
echo $P5
echo $P6
echo $P7
echo $P8
HANGON=`read -p "and..."`
echo "but then it finishes up with $P9 and $P10"

echo 'and when we put it together we get'
echo $PFIN
