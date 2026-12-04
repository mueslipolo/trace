# How tuning works

Pictures first: every picture below is a real run of `npm run tune` on one diagram, drawn by the engine (`npm run build:docs`). Lower cost is clearer: fewer crossings and bends, boxes lined up and evenly spread.

## The journey

<table>
<tr><th>1. As written: cost 126</th><th>2. Tuned: cost 80 (37% clearer)</th></tr>
<tr><td valign="top"><img src="images/tune/untuned.png" alt="The diagram as the engine draws it on its own" width="100%"></td><td valign="top"><img src="images/tune/tuned.png" alt="The same diagram with its tuned line" width="100%"></td></tr>
</table>

The search wrote one line at the end of the file; the diagram is drawn with it from then on, the same every time:

```
tuned v0.1.0, seed 4187, place brandes, order none, layout zones, spacing 0.8, rows ad+recommendation+catalog+cart+shipping+currency+checkout, span frontend
```

<!-- source examples/holdout/online-boutique.trace "Trace source of this diagram" -->
<details><summary>Trace source of this diagram</summary>

```
# Adapted from the architecture diagram of GoogleCloudPlatform/microservices-demo (Online Boutique), README (Apache 2.0)
title "Online Boutique microservices"

pill user [user]: Users
loadgen: Load generator | Python, Locust
frontend [browser]: Frontend | Go, HTTP
ad: Ad service | Java
recommendation: Recommendation | Python
catalog: Product catalog | Go
cart: Cart service | C#
store redis [cache]: Redis cache
checkout: Checkout | Go
payment [credit-card]: Payment | Node.js
email [mail]: Email | Python
shipping [truck]: Shipping | Go
currency: Currency | Node.js

user -> frontend
loadgen -> frontend
frontend -> ad
frontend -> recommendation
frontend -> catalog
frontend -> cart
frontend -> shipping
frontend -> currency
frontend -> checkout
recommendation -> catalog
cart -> redis
checkout -> payment
checkout -> email
checkout -> shipping
checkout -> currency
checkout -> cart
checkout -> catalog
```

</details>
<!-- /source -->

## 1. The knobs

One setting changed at a time. The search tries them together.

<table>
<tr><th><code>direction right</code>: 126</th><th><code>direction down</code>: 131</th></tr>
<tr><td valign="top"><img src="images/tune/knob-direction-right.png" alt="direction right" width="100%"></td><td valign="top"><img src="images/tune/knob-direction-down.png" alt="direction down" width="100%"></td></tr>
<tr><th><code>spacing 0.8</code>: 132</th><th><code>spacing 1.35</code>: 133</th></tr>
<tr><td valign="top"><img src="images/tune/knob-spacing-0-8.png" alt="spacing 0.8" width="100%"></td><td valign="top"><img src="images/tune/knob-spacing-1-35.png" alt="spacing 1.35" width="100%"></td></tr>
<tr><th><code>rows ad+recommendation+… (7 boxes)</code>: 132</th><th><code>rows ad+recommendation+… (7 boxes), span frontend</code>: 89</th></tr>
<tr><td valign="top"><img src="images/tune/knob-rows-ad-recommendation-catalog-cart-shipping-currency-checkout.png" alt="rows ad+recommendation+catalog+cart+shipping+currency+checkout" width="100%"></td><td valign="top"><img src="images/tune/knob-rows-ad-recommendation-catalog-cart-shipping-currency-checkout-span-frontend.png" alt="rows ad+recommendation+catalog+cart+shipping+currency+checkout, span frontend" width="100%"></td></tr>
</table>

## 2. A generation

12 sets of knobs, each drawn and scored ([how the score works](how-scoring-works.md)). The first is always the engine left to itself, so the result is never worse. The best eight of the first generation:

<table>
<tr><th>★ 87</th><th>117</th><th>120</th><th>121</th></tr>
<tr><td valign="top"><img src="images/tune/gen1-0.png" alt="tuned seed 6990, place brandes, order nodes, cycles order, layout zones, spacing 1.1, rows ad+recommendation+catalog+cart+shipping+currency+checkout, span frontend" width="100%"></td><td valign="top"><img src="images/tune/gen1-1.png" alt="tuned direction down, across on, seed 4777, place simplex, order edges, cycles greedy, rows ad+recommendation+catalog+cart+shipping+currency+checkout" width="100%"></td><td valign="top"><img src="images/tune/gen1-2.png" alt="tuned direction down, across on, seed 9310, place brandes, cycles greedy, layout compound, spacing 0.9, rows ad+recommendation+catalog+cart+shipping+currency+checkout" width="100%"></td><td valign="top"><img src="images/tune/gen1-3.png" alt="tuned direction down, across on, order none, cycles greedy, layout flat, spacing 1.35, rows ad+recommendation+catalog+cart+shipping+currency+checkout" width="100%"></td></tr>
<tr><th>126</th><th>127</th><th>131</th><th>133</th></tr>
<tr><td valign="top"><img src="images/tune/gen1-4.png" alt="(nothing: the engine left to itself)" width="100%"></td><td valign="top"><img src="images/tune/gen1-5.png" alt="tuned direction down, seed 5069, place simplex, order nodes, cycles order, layout flat, spacing 1.1" width="100%"></td><td valign="top"><img src="images/tune/gen1-6.png" alt="tuned seed 4990, place brandes, order none, cycles order, layout compound, spacing 1.1, rows ad+recommendation+catalog+cart+shipping+currency+checkout" width="100%"></td><td valign="top"><img src="images/tune/gen1-7.png" alt="tuned direction down, across off, cycles order, layout zones, spacing 1.1" width="100%"></td></tr>
</table>

## 3. Children

The best two stay. The others are children of two good parents: each knob from one parent or the other, now and then a random one.

<table>
<tr><th>Parent A: 137</th><th>Parent B: 131</th><th>Child: 121</th></tr>
<tr><td valign="top"><img src="images/tune/parent-a.png" alt="Parent A" width="100%"></td><td valign="top"><img src="images/tune/parent-b.png" alt="Parent B" width="100%"></td><td valign="top"><img src="images/tune/child.png" alt="Their child" width="100%"></td></tr>
</table>

| knob | A | B | child | from |
|---|---|---|---|---|
| direction | `down` | *auto* | *auto* | B |
| seed | *auto* | `4990` | `5782` | random |
| order | *auto* | `none` | `none` | B |
| cycles | *auto* | `order` | `order` | B |
| layout | `flat` | `compound` | `compound` | B |
| spacing | `1` | `1.1` | `1.1` | B |
| rows `ad+recommendation+…` (7 boxes) | no | yes | no | random |

## 4. Progress

The best cost, generation after generation (8 here; `npm run tune` goes on for a minute, the playground's Tune button for 30 seconds).

<img src="images/tune/progress.png" alt="The best cost over the generations" width="520">

## 5. What the author writes wins

A `direction` or `spacing` you wrote is never tuned, nor rows you wrote. The tuned line is text: keep it, edit it, delete it. After a big edit, tune again.
