---
title: "Making a custom MIDI controller from mechanical keyboard components"
created: 2026-12-28T15:58:04-06:00
date: 2026-12-28T18:25:05-06:00
draft: false
slug: making-a-custom-midi-controller
description:
tags: [music, electronics, maker, build]
---

I made a custom MIDI controller from mechanical keyboard components. This post is a description of the build process and the components.

[Here's a YouTube video I made demonstrating the MIDI controller](https://youtu.be/4o7k-857Rc4) with some simple live looping in Bitwig.

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501314/mech%20keyboard%20MIDI%20controller/20261228_120417_gqhkfk.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/v1798501314/mech%20keyboard%20MIDI%20controller/20261228_120417_gqhkfk.jpg" alt="top view of the completed board with all keycaps installed">
</a>
{{</raw>}}

## Inspiration

Ever since I got my first mechanical keyboard a few years ago, I've wondered how a mechanical keyboard MIDI controller would feel. I'm not in love with cheap synth-style MIDI controllers and I was curious if I could make something functional that had a better tactile experience.

For the holidays, my work gifted every employee a stipend to use to "be a maker", and this project felt like the perfect use for these funds!

## Process

I used Claude to generate `.dxf` files for the top and bottom plate based on my description of the size and layout I was aiming to achieve. The files I used are [available on github](https://github.com/ericyd/blog/blob/b342c3a73f9d0fc24d2d41ab122148424b5223ab/uploads/making-a-custom-midi-controller). I used [SendCutSend](https://app.sendcutsend.com) to custom cut the plates, with the top plate cut from aluminum for stiffness and the bottom plate from clear acrylic for looking cool and saving money. Claude also [wrote a Python script](https://github.com/ericyd/blog/blob/b342c3a73f9d0fc24d2d41ab122148424b5223ab/uploads/making-a-custom-midi-controller/code.py) used by the micro controller to process the key presses into MIDI notes, as well as generating a build plan for soldering the parts together. I did all the soldering and manual construction myself.

In total it took me about 5-6 hours to build + solder, about 3 hours record myself live-looping (composing, sound design, recording) and then [make the demo video](https://youtu.be/4o7k-857Rc4), and about an hour or two to write this post, crop photos, edit, etc.

## Parts

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798497404/mech%20keyboard%20MIDI%20controller/20261216_125214_nzxq4n.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/w_600/v1798497404/mech%20keyboard%20MIDI%20controller/20261216_125214_nzxq4n.jpg" alt="all the parts laid out on a table" loading="lazy">
</a>
{{</raw>}}

This was the essential parts list. In total it cost about $300 for all the parts at the time I bought them. You could save some money by using clear acrylic for both plates, as the aluminum plate was about $45 vs about $18 for the same plate in clear acrylic. You could probably also save a few bucks by buying everything from Amazon, but I tried to support a variety of retailers for this project.

- [25 2.25u keycaps](https://spkeyboards.com/collections/f10-flat-keycaps/products/f10-profile-flat-keycaps?variant=49690798752022) for the primary keyboard keys. I got two colors so the "black" keys would not have the same color as the "white" keys, but obviously you could do whatever you like.
- [2 1u keycaps](https://spkeyboards.com/collections/f10-flat-keycaps/products/f10-profile-flat-keycaps?variant=49690798588182) for the octave up/down keys.
- 25 stabilizers. I bought [7 of these 4 packs](https://keebsforall.com/products/durock-plate-mounted-stabilizers)
- [27 Switches](https://mechanicalkeyboards.com/products/gateron-g-pro-30-yellow-50g-linear-pcb-mount)
- [Soldering iron and solder](https://www.amazon.com/dp/B087767KNW?th=1)
- [Top and bottom plates](sendcutsend.com)
- [KB2040 controller](https://www.adafruit.com/product/5302)
- USB-C cable
- [10 M2.5 standoffs, 10mm each](https://www.amazon.com/gp/product/B0H2HMVZ12/ref=sw_img_1?smid=A2EXY88YOB5TV0&th=1) to hold the two plates apart. You could make it taller if you wanted more space inside, but I don't think you could realistically go any shorter.
- [Flux pen](https://www.adafruit.com/product/3468). I ended up using this when soldering the diodes, but you might not need this if you are better at soldering than me or have more knowledge about soldering.
- [Wire](https://www.adafruit.com/product/1311)
- [Flush cutters](https://www.adafruit.com/product/152). I bought these on Claude's recommendation but I don't think they were super necessary, the cutter built into my wire strippers worked just fine.
- [50 pack of diodes](https://www.digikey.com/en/products/detail/onsemi/1N4148-T26A/4314794)
- Wire strippers

## Build plan

First I downloaded some library files for the KB2040 controller from [circuitpython.org](https://circuitpython.org) and drag-n-dropped them into the controller when connected via USB.

For constructing the board, I first assembled all the stabilizers and installed them in the keyboard. Then I inserted the switches. Next I installed the keycaps. It was nice to install the keycaps before soldering; maybe there are other ways to do it but for me the stabilizers were hard to lock into the keycap without holdering the back of the plate, which would have been tricky after soldering.

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501310/mech%20keyboard%20MIDI%20controller/20261217_124905_pwucbm.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/w_600/v1798501310/mech%20keyboard%20MIDI%20controller/20261217_124905_pwucbm.jpg" alt="top plate with switches and stabilizers installed, top view" loading="lazy">
</a>
{{</raw>}}

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501310/mech%20keyboard%20MIDI%20controller/20261217_130804_yxicej.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/w_600/v1798501310/mech%20keyboard%20MIDI%20controller/20261217_130804_yxicej.jpg" alt="top plate with switches and stabilizers installed, bottom view" loading="lazy">
</a>
{{</raw>}}

I followed the soldering plan devised by Claude and it worked the first time so no complaints!

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798497374/mech%20keyboard%20MIDI%20controller/Wiring_diagram_jps32v.png">
  <img src="https://res.cloudinary.com/ericyd/image/upload/w_600/v1798497374/mech%20keyboard%20MIDI%20controller/Wiring_diagram_jps32v.png" alt="Wiring diagram indicating which wires connect to which pins on which switches" loading="lazy">
</a>
{{</raw>}}

I started by soldering diodes to one of the pins on the switches, then connected all the diodes with "row" wires.

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501311/mech%20keyboard%20MIDI%20controller/20261227_140143_kcvgtb.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/v1798501311/mech%20keyboard%20MIDI%20controller/20261227_140143_kcvgtb.jpg" alt="diodes with one leg wrapped around a keyboard pin" loading="lazy">
</a>
{{</raw>}}

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501311/mech%20keyboard%20MIDI%20controller/20261227_141430_eveny7.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/w_600/v1798501311/mech%20keyboard%20MIDI%20controller/20261227_141430_eveny7.jpg" alt="Me, soldering a diode to a switch pin" loading="lazy">
</a>
{{</raw>}}

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501311/mech%20keyboard%20MIDI%20controller/20261227_171310_xxxgnp.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/w_600/v1798501311/mech%20keyboard%20MIDI%20controller/20261227_171310_xxxgnp.jpg" alt="A close-up view of soldered wires and diodes connected to switch pins." loading="lazy">
</a>
{{</raw>}}

Last, I connected the other pins with "column wires".

When all the "row" wires and "column" wires were connected, I soldered them to the KB2040 controller pads.

Feel free to roast my soldering: the only other time I've soldered anything was a new headphone jack on some old headphones, and that was about 15 years ago.

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501313/mech%20keyboard%20MIDI%20controller/20261228_114442_mgdlef.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/v1798501313/mech%20keyboard%20MIDI%20controller/20261228_114442_mgdlef.jpg" alt="close-up of soldering the wires to the KB2040 controller" loading="lazy">
</a>
{{</raw>}}

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501313/mech%20keyboard%20MIDI%20controller/20261228_120139_gcomux.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/v1798501313/mech%20keyboard%20MIDI%20controller/20261228_120139_gcomux.jpg" alt="back view of the completed board with all soldering complete and clear acrylic back panel installed" loading="lazy">
</a>
{{</raw>}}

{{<raw>}}
<a href="https://res.cloudinary.com/ericyd/image/upload/v1798501313/mech%20keyboard%20MIDI%20controller/20261228_120151_hbqwbe.jpg" target="_blank">
  <img src="https://res.cloudinary.com/ericyd/image/upload/v1798501313/mech%20keyboard%20MIDI%20controller/20261228_120151_hbqwbe.jpg" alt="side view of the completed board" loading="lazy">
</a>
{{</raw>}}

## Testing

It worked the first time I plugged it in! I was pleasantly surprised because my soldering was really questionable in a few places and I had no idea if Claude's plan or python script would work. But it did! I immediately got MIDI inputs in Bitwig which is what I expected.

## Reflections/conclusion

1. I had a lot of fun with this project.
2. The MIDI controller is not velocity-sensitive, for that I would need magnetic switches which I didn't want to deal with. But, it could be a cool upgrade in the future.
3. The keycaps are very slippery compared to a normal MIDI controller, it is pretty hard to play. I would like to explore other keycaps, or maybe just adding a rubbery surface material to provide more friction.
4. In a standard MIDI controller/piano/musical keyboard, the black keys are raised above the white keys. It turns out this is a really nice ergonomic feature and omitting this detail makes my controller much harder to play. However, I don't know how I would get around this without substantially increasing the complexity of the build.
5. The sound of the keys is not amazing (as in, the acoustic sound of the keyboard itself, not the way it triggers MIDI notes). I have heard that lubricating the stabilizers could help, which I may try eventually. The key sound is a big deal in mechanical-keyboard-phile communities, but its not really a deal breaker for me because typically when I'm using a MIDI controller I'm jamming with headphones on so I don't hear the controller itself too much.
6. The feel of the keys is pretty nice overall. Not totally amazing, but nice enough to be worth the experiment. I think with the improvements of increased friction and lubricated stabilizers, I would probably use this keyboard regularly over my existing 2-octave MIDI controller.
7. I'm ~~bad~~ inexperienced at soldering. You can see wires sticking out of the side of the build. Eh, that's fine, its just for home use.
