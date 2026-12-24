"""Gera arquivos de teste cheios de rastros (EXIF, XMP, IPTC, texto de PNG, C2PA de verdade, etiquetas de vídeo).

Uso: python gerar_amostras.py <pasta de saída> <pasta com chain.pem e leaf.p8>
Precisa de Pillow, ffmpeg e c2pa-python (pip install c2pa-python). O certificado é de teste (gerado com openssl).
"""
import io
import json
import struct
import subprocess
import sys
import zlib
from pathlib import Path

from PIL import Image, ImageCms, ImageDraw, PngImagePlugin

SAIDA = Path(sys.argv[1])
CERTS = Path(sys.argv[2])
SAIDA.mkdir(parents=True, exist_ok=True)

XMP = """<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"
 xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
 xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/" xmlns:stEvt="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#"
 xmp:CreatorTool="Adobe Firefly" photoshop:Credit="Made with Google AI" xmpMM:DocumentID="xmp.did:1234abcd"
 Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia">
<Iptc4xmpExt:AISystemUsed>Midjourney</Iptc4xmpExt:AISystemUsed>
<Iptc4xmpExt:AIPromptInformation>gato astronauta na lua, foto realista</Iptc4xmpExt:AIPromptInformation>
<dc:creator><rdf:Seq><rdf:li>Fulano de Tal</rdf:li></rdf:Seq></dc:creator>
<xmpMM:History><rdf:Seq><rdf:li stEvt:action="created" stEvt:softwareAgent="Adobe Firefly 3"/></rdf:Seq></xmpMM:History>
</rdf:Description></rdf:RDF></x:xmpmeta>"""


def base(tamanho=(640, 480)):
    im = Image.new('RGB', tamanho, '#3355cc')
    d = ImageDraw.Draw(im)
    for i in range(0, tamanho[0], 16):
        d.line([(i, 0), (tamanho[0] - i, tamanho[1])], fill=(i % 255, 120, 200), width=3)
    d.text((20, 20), 'TESTE', fill='white')
    return im


def exif_cheio():
    e = Image.Exif()
    e[0x010F] = 'Google'
    e[0x0110] = 'Pixel 9 Pro'
    e[0x0131] = 'Midjourney v7'
    e[0x010E] = 'gato astronauta'
    e[0x013B] = 'Fulano de Tal'
    e[0x0132] = '2026:12:20 10:00:00'
    ex = e.get_ifd(0x8769)
    ex[0x9003] = '2026:12:20 09:59:00'
    ex[0x9286] = b'ASCII\0\0\0prompt: gato astronauta, 8k'
    ex[0xA431] = 'SN-998877'
    gps = e.get_ifd(0x8825)
    gps[1] = 'S'
    gps[2] = (23.0, 33.0, 0.0)
    gps[3] = 'W'
    gps[4] = (46.0, 38.0, 0.0)
    return e


def seg(marcador, dados):
    return bytes([0xFF, marcador]) + struct.pack('>H', len(dados) + 2) + dados


def iptc():
    def ds(n, v):
        v = v.encode()
        return bytes([0x1C, 2, n]) + struct.pack('>H', len(v)) + v
    corpo = ds(80, 'Fulano de Tal') + ds(110, 'Made with Google AI') + ds(120, 'Legenda escondida')
    if len(corpo) % 2:
        corpo += b'\0'
    return b'Photoshop 3.0\0' + b'8BIM' + struct.pack('>H', 0x0404) + b'\0\0' + struct.pack('>I', len(corpo)) + corpo


def assinar(origem, destino, mime):
    import c2pa
    info = c2pa.C2paSignerInfo(b'es256', (CERTS / 'chain.pem').read_bytes(), (CERTS / 'leaf.p8').read_bytes(), None)
    signer = c2pa.Signer.from_info(info)
    manifesto = {
        'claim_generator_info': [{'name': 'OpenAI Teste', 'version': '1.0'}],
        'title': 'teste',
        'assertions': [{'label': 'c2pa.actions', 'data': {'actions': [{
            'action': 'c2pa.created',
            'digitalSourceType': 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia',
            'softwareAgent': {'name': 'Gerador de IA de teste'},
        }]}}],
    }
    builder = c2pa.Builder(json.dumps(manifesto))
    with open(origem, 'rb') as s, open(destino, 'w+b') as d:
        builder.sign(signer, mime, s, d)


# JPEG com tudo
buf = io.BytesIO()
srgb = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
base().save(buf, 'JPEG', quality=90, exif=exif_cheio(), icc_profile=srgb)
j = buf.getvalue()
extra = seg(0xE1, b'http://ns.adobe.com/xap/1.0/\0' + XMP.encode()) + seg(0xED, iptc()) + seg(0xFE, b'Gerado por IA no ChatGPT')
j = j[:2] + extra + j[2:] + b'\0\0\0\x18ftypmp42 video escondido da foto com movimento'
(SAIDA / 'foto-cheia.jpg').write_bytes(j)
assinar(SAIDA / 'foto-cheia.jpg', SAIDA / 'foto-c2pa.jpg', 'image/jpeg')

# PNG do Stable Diffusion
info = PngImagePlugin.PngInfo()
info.add_text('parameters', 'gato astronauta, foto realista\nNegative prompt: feio\nSteps: 30, Sampler: DPM++ 2M, Model: sdxl_base')
info.add_text('Software', 'ComfyUI')
info.add_itxt('XML:com.adobe.xmp', XMP)
info.add_text('Comment', 'feito por IA, versão comprimida', zip=True)
info.add(b'tIME', struct.pack('>HBBBBB', 2026, 12, 20, 10, 0, 0))
img = base().convert('RGBA')
img.putpixel((0, 0), (0, 0, 0, 0))
img.save(SAIDA / 'imagem-sd.png', pnginfo=info, exif=exif_cheio())
p = (SAIDA / 'imagem-sd.png').read_bytes()
(SAIDA / 'imagem-sd.png').write_bytes(p + b'dados soltos depois do fim')
assinar(SAIDA / 'imagem-sd.png', SAIDA / 'imagem-c2pa.png', 'image/png')

# PNG com perfil de cor (a data e o programa do perfil saem, as cores ficam)
info2 = PngImagePlugin.PngInfo()
info2.add_text('Description', 'feito com DALL-E')
base().save(SAIDA / 'imagem-icc.png', pnginfo=info2, icc_profile=srgb)

# WebP com EXIF e XMP
base().save(SAIDA / 'imagem.webp', 'WEBP', quality=85, exif=exif_cheio(), xmp=XMP.encode(), icc_profile=srgb)
assinar(SAIDA / 'imagem.webp', SAIDA / 'imagem-c2pa.webp', 'image/webp')

# GIF animado com comentário e XMP
quadros = [base((160, 120)).convert('P'), base((160, 120)).transpose(Image.FLIP_LEFT_RIGHT).convert('P')]
quadros[0].save(SAIDA / 'anim.gif', save_all=True, append_images=quadros[1:], loop=0, duration=200, comment=b'feito no Midjourney')
g = bytearray((SAIDA / 'anim.gif').read_bytes())
xmp_gif = b'\x21\xFF\x0BXMP DataXMP' + XMP.encode() + bytes([1]) + bytes(range(255, -1, -1)) + b'\x00'
fim = g.rindex(b'\x3B')
(SAIDA / 'anim.gif').write_bytes(bytes(g[:fim]) + xmp_gif + b'\x3B')


def ff(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], check=True)


ent = ['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3']
meta = ['-metadata', 'title=Vídeo feito no Hailuo', '-metadata', 'comment=prompt: gato astronauta (MiniMax)',
        '-metadata', 'artist=Fulano de Tal', '-metadata', 'creation_time=2026-12-20T10:00:00Z']
ff(*ent, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', *meta, SAIDA / 'video-x264.mp4')
ff(*ent, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', *meta, '-movflags', '+faststart', SAIDA / 'video-rapido.mp4')
# área sem uso escondida no fim do mdat (último bloco do arquivo com +faststart)
v = bytearray((SAIDA / 'video-rapido.mp4').read_bytes())
i = v.rindex(b'mdat') - 4
segredo = b'SEGREDO ESCONDIDO: gerado por Sora da OpenAI ' * 20
struct.pack_into('>I', v, i, struct.unpack_from('>I', v, i)[0] + len(segredo))
(SAIDA / 'video-rapido.mp4').write_bytes(bytes(v) + segredo)
ff(*ent, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', *meta, '-movflags', 'frag_keyframe+empty_moov', SAIDA / 'video-fragmentado.mp4')
ff(*ent, '-c:v', 'libx265', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=error', '-c:a', 'aac', *meta, SAIDA / 'video-x265.mp4')
ff(*ent, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', *meta, '-metadata', 'location=-23.5500-046.6333/',
   '-metadata', 'make=Apple', '-metadata', 'model=iPhone 16', '-movflags', 'use_metadata_tags', '-f', 'mov', SAIDA / 'video.mov')
ff(*ent, '-c:v', 'libvpx-vp9', '-b:v', '300k', '-deadline', 'realtime', '-c:a', 'libopus', *meta, SAIDA / 'video.webm')
assinar(SAIDA / 'video-x264.mp4', SAIDA / 'video-c2pa.mp4', 'video/mp4')
# um bloco livre com texto, como o que alguns geradores deixam
v = (SAIDA / 'video-c2pa.mp4').read_bytes()
livre = b'IsoMedia File Produced by Google, 5-11-2011'
(SAIDA / 'video-c2pa.mp4').write_bytes(v + struct.pack('>I', 8 + len(livre)) + b'free' + livre)
print('ok', sorted(x.name for x in SAIDA.iterdir()))
