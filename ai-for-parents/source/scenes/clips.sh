P=../v/bin/python
$P table.py stops go,wide 1600 40 jpg
$P table.py 1-309 832 10
$P open.py ../fr/a%04d.jpg 896 504 10 1-211
$P room.py ../fr/r%04d.jpg 896 504 10 $(seq -s, 1 2 83) 900000
for k in dna hand moon fusion; do $P $k.py ../fr/$k%04d.jpg 896 504 $([ $k = fusion ] && echo 8 || echo 14) $(seq -s, 1 3 61); done
