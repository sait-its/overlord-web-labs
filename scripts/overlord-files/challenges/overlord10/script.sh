#!/bin/bash
# See if you can figure out what the script is doing....
echo "this is a script for old Super Mario Brothers fans"
echo "the password is the phrase from the passwdinhere.txt file with all the wrong characters removed"
read -p "Enter to continue" GO
VAR=`cat ./passwdinhere.txt`

echo $VAR
VAR2=`echo $VAR | cut -dy -f 1,2,3,4,5,6,7,8 --output-delimiter="" | tr -d '\0'`
echo $VAR2
VAR3=`echo $VAR2 | cut -dt -f 1,2,3,4,5,6,7,8 --output-delimiter="" | tr -d '\0' `
echo $VAR3
VAR4=`echo $VAR3 | cut -d6 -f 1,2,3,4,5,6,7,8 --output-delimiter="" | tr -d '\0'`
echo $VAR4
VAR5=`echo $VAR4 | cut -dz -f 1,2,3,4,5,6,7,8 --output-delimiter="" | tr -d '\0'`
echo $VAR5
VAR6=`echo $VAR5 | cut -dm -f 1,2,3,4,5,6,7,8 --output-delimiter="" | tr -d '\0'`
echo $VAR6
VAR7=`echo $VAR6 | cut -d8 -f 1,2,3,4,5,6,7,8 --output-delimiter="" | tr -d '\0'`
echo $VAR7
VAR8=`echo $VAR7 | cut -d2 -f 1,2,3,4,5,6,7,8 --output-delimiter="" | tr -d '\0'`
echo $VAR8

