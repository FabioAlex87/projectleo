# Leo e as Bolachas Perdidas

Pequeno jogo 3D feito com [Three.js](https://threejs.org/) com dois modos de jogo:

## Modos de Jogo

### 🌿 Jardim (Clássico)
Ajuda o Leo a recolher **15 ossos** num jardim ao fim da tarde antes que o tempo acabe, desviando-se dos robôs patrulha.
- **WASD / Setas**: Mover o Leo
- **Shift**: Correr (consome energia)
- **Espaço / P**: Pausar / Continuar
- **R**: Reiniciar
- **Telemóvel**: Joystick virtual e botão **CORRER**

### 🚆 Comboio (estilo Subway Surfers)
Corre pelos carris ao pôr do sol! Desvia-te de comboios em movimento, sobe pelas rampas para correr em cima das carruagens, salta barreiras baixas e baixa-te sob barreiras aéreas.
- **A / D** ou **← / →**: Mudar de linha
- **W / ↑ / Espaço**: Saltar
- **S / ↓**: Baixar / Descer rápido
- **P / Esc**: Pausar
- **R**: Reiniciar
- **Telemóvel**: Desliza (*swipe*) para a esquerda, direita, cima ou baixo

## Executar localmente

Como o projeto usa ES Modules (`importmap`), serve a pasta com um servidor HTTP local:

```bash
python3 -m http.server 8000
```

Depois abre `http://localhost:8000` no browser.
