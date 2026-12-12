"""Rend les paquets de `ear/` importables quel que soit le dossier d'où l'on lance pytest."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
