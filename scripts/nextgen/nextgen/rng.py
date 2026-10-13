"""Deterministic randomness: SplitMix64, one independent stream per entity and purpose.

The contract forbids runtime iteration order or the clock from shaping the
data, and adding one record must not rename every child. So no global random
state exists: each stream is seeded from blake2b(seed + ":" + stream name),
and a stream name says what it decides ("names:pupil:<key>"). Python's
`random` module is not used anywhere in the generator.
"""

import hashlib
import math

from .plan import SEED

MASK = (1 << 64) - 1


class Stream:
    __slots__ = ("state",)

    def __init__(self, name):
        digest = hashlib.blake2b(f"{SEED}:{name}".encode(), digest_size=8).digest()
        self.state = int.from_bytes(digest, "big")

    def next_u64(self):
        self.state = (self.state + 0x9E3779B97F4A7C15) & MASK
        z = self.state
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK
        return z ^ (z >> 31)

    def random(self):
        """A float in [0, 1) from the top 53 bits."""
        return (self.next_u64() >> 11) * (1.0 / (1 << 53))

    def below(self, n):
        """An integer in [0, n) without modulo bias."""
        if n <= 0:
            raise ValueError("below() needs n > 0")
        limit = MASK - (MASK % n)
        while True:
            value = self.next_u64()
            if value < limit:
                return value % n

    def randint(self, low, high):
        """An integer in [low, high], both inclusive."""
        return low + self.below(high - low + 1)

    def chance(self, p):
        return self.random() < p

    def choice(self, items):
        return items[self.below(len(items))]

    def weighted(self, items, weights):
        total = sum(weights)
        point = self.random() * total
        for item, weight in zip(items, weights):
            point -= weight
            if point < 0:
                return item
        return items[-1]

    def shuffle(self, items):
        """Fisher-Yates in place; returns the list for convenience."""
        for i in range(len(items) - 1, 0, -1):
            j = self.below(i + 1)
            items[i], items[j] = items[j], items[i]
        return items

    def sample(self, items, k):
        pool = list(items)
        self.shuffle(pool)
        return pool[:k]

    def gauss(self, mu=0.0, sigma=1.0):
        """Box-Muller; deterministic on one machine (the recorded reproducibility boundary)."""
        u1 = self.random() or 1e-12
        u2 = self.random()
        return mu + sigma * math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * math.pi * u2)


def stream(name):
    return Stream(name)
