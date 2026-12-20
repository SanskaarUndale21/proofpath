"""Rasch (1PL IRT) model: EAP ability estimate, Fisher information item pick,
and an explainable theta -> level mapping.

Why Rasch: the kit gives one difficulty per item and ~40 responses per item,
too few to fit discrimination reliably. Rasch is transparent: P(correct)
depends only on (ability - difficulty), easy to explain to a learner.
"""
import math

GRID = [i / 10 for i in range(-40, 41)]  # theta grid -4..4
PRIOR = [math.exp(-t * t / 2) for t in GRID]  # N(0,1) prior

# theta cut points -> level (0..4 scale from skills/levels.md)
# Chosen so a learner at a cut point has ~50% chance on items of that band:
# items in the bank span b = -2.0 .. 2.25.
CUTS = [(-1.5, 1), (-0.25, 2), (0.9, 3), (1.9, 4)]
LEVEL_BAND_TEXT = {
    1: "solves easy items (difficulty below -1.5) about half the time",
    2: "reliably solves easy items, about half of medium ones",
    3: "reliably solves medium items (difficulty around 0 to 1)",
    4: "solves the hardest items in the bank (difficulty near 2)",
}


def p_correct(theta, b):
    return 1 / (1 + math.exp(-(theta - b)))


def _prior(mu):
    return PRIOR if not mu else [math.exp(-(t - mu) ** 2 / 2) for t in GRID]


def posterior(responses, mu=0.0):
    """Normalised posterior weights over GRID with a N(mu, 1) prior."""
    post = []
    for t, pr in zip(GRID, _prior(mu)):
        lik = pr
        for b, c in responses:
            p = p_correct(t, b)
            lik *= p if c else (1 - p)
        post.append(lik)
    z = sum(post) or 1e-300
    return [w / z for w in post]


def p_above(responses, cut, mu=0.0):
    """Posterior probability that ability is at or above cut: how sure we are a claimed level is met."""
    return round(sum(w for t, w in zip(GRID, posterior(responses, mu)) if t >= cut), 4)


def level_cut(level):
    """theta at which a level starts (the claim boundary). Level 0 or below: -inf."""
    return next((c for c, l in CUTS if l == level), -9.0)


def eap(responses, mu=0.0):
    """responses: list of (b, correct). mu: prior mean (0 = the population; a claimed level's cut in claims mode).
    Returns (theta, se)."""
    post = []
    for t, pr in zip(GRID, _prior(mu)):
        lik = pr
        for b, c in responses:
            p = p_correct(t, b)
            lik *= p if c else (1 - p)
        post.append(lik)
    z = sum(post) or 1e-300
    mean = sum(t * w for t, w in zip(GRID, post)) / z
    var = sum((t - mean) ** 2 * w for t, w in zip(GRID, post)) / z
    return round(mean, 3), round(math.sqrt(var), 3)


def info(theta, b):
    p = p_correct(theta, b)
    return p * (1 - p)


def pick_item(theta, candidates, weight=None):
    """candidates: item dicts with 'b' (and 'type'). Max Fisher info at theta,
    optionally weighted by item kind so doing-items beat recall-items on near ties."""
    w = weight or {}
    return max(candidates, key=lambda it: info(theta, it["b"]) * w.get(it.get("type"), 1.0)) if candidates else None


def theta_to_level(theta, n_correct):
    if n_correct == 0:
        return 0
    lvl = 0
    for cut, l in CUTS:
        if theta >= cut:
            lvl = l
    return max(lvl, 1)
