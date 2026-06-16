const express = require('express')
const http = require('http')
const { Server } = require('socket.io')

const app = express()
const server = http.createServer(app)
const io = new Server(server)

app.use(express.static('public'))

const words = [
    '猫', '狗', '大象', '兔子', '乌龟', '老鹰', '蝴蝶', '鲨鱼', '熊猫', '长颈鹿',
    '苹果', '西瓜', '汉堡', '冰淇淋', '蛋糕', '饺子', '火锅', '鸡腿', '面条', '寿司',
    '医生', '消防员', '厨师', '宇航员', '海盗', '魔法师', '忍者', '警察', '画家', '快递员',
    '自行车', '飞机', '火箭', '帆船', '热气球', '摩托车', '滑板', '潜水艇', '马车', '缆车',
    '太阳', '月亮', '彩虹', '闪电', '火山', '瀑布', '沙漠', '冰川', '陨石', '极光',
    '吉他', '钢琴', '鼓', '麦克风', '小提琴', '口琴', '喇叭', '耳机', '唱片', '指挥家',
    '雨伞', '眼镜', '时钟', '钥匙', '灯笼', '气球', '帐篷', '望远镜', '沙漏', '指南针',
    '打篮球', '游泳', '滑雪', '钓鱼', '冲浪', '射箭', '跳绳', '举重', '瑜伽', '拳击',
    '圣诞老人', '僵尸', '吸血鬼', '机器人', '美人鱼', '独角兽', '恐龙', '外星人', '超人', '木乃伊',
]

function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]]
    }
    return arr
}

const rooms = {}

function getRoom(roomCode) {
    return rooms[roomCode]
}

function generateRoomCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase()
}

io.on('connection', (socket) => {
    let currentRoom = null
    let currentNick = ''

    socket.on('createRoom', (nickname) => {
        const roomCode = generateRoomCode()
        rooms[roomCode] = {
            code: roomCode,
            players: [{ id: socket.id, nickname, host: true, score: 0 }],
            state: 'waiting',
            round: 0,
            totalRounds: 5,
            drawerIndex: 0,
            word: '',
            timer: null,
            timeLeft: 60,
            usedWords: [],
        }
        currentRoom = roomCode
        currentNick = nickname
        socket.join(roomCode)
        socket.emit('roomJoined', { roomCode, players: rooms[roomCode].players, isHost: true })
    })

    socket.on('joinRoom', ({ roomCode, nickname }) => {
        const room = getRoom(roomCode)
        if (!room) { socket.emit('errorMsg', '房间不存在'); return }
        if (room.state !== 'waiting') { socket.emit('errorMsg', '游戏已开始，无法加入'); return }
        if (room.players.length >= 8) { socket.emit('errorMsg', '房间已满'); return }

        room.players.push({ id: socket.id, nickname, host: false, score: 0 })
        currentRoom = roomCode
        currentNick = nickname
        socket.join(roomCode)
        socket.emit('roomJoined', { roomCode, players: room.players, isHost: false })
        io.to(roomCode).emit('playersUpdated', room.players)
    })

    socket.on('startGame', () => {
        const room = getRoom(currentRoom)
        if (!room) return
        const player = room.players.find(p => p.id === socket.id)
        if (!player || !player.host) return
        if (room.players.length < 2) { socket.emit('errorMsg', '至少需要 2 名玩家'); return }

        room.players.forEach(p => p.score = 0)
        room.state = 'playing'
        room.round = 0
        room.drawerIndex = 0
        room.usedWords = []
        shuffle(room.players)
        nextRound(room)
    })

    socket.on('draw', (data) => {
        if (!currentRoom) return
        socket.to(currentRoom).emit('draw', data)
    })

    socket.on('clearCanvas', () => {
        if (!currentRoom) return
        socket.to(currentRoom).emit('clearCanvas')
    })

    socket.on('guess', (word) => {
        const room = getRoom(currentRoom)
        if (!room || room.state !== 'playing') return
        const player = room.players.find(p => p.id === socket.id)
        if (!player) return
        const drawer = room.players[room.drawerIndex]
        if (player.id === drawer.id) return

        io.to(currentRoom).emit('chatMessage', {
            type: 'guess',
            nick: player.nickname,
            text: word,
        })

        if (word.trim().toLowerCase() === room.word.trim().toLowerCase()) {
            const bonus = Math.max(10, room.timeLeft)
            player.score += bonus
            drawer.score += 5
            io.to(currentRoom).emit('chatMessage', {
                type: 'correct',
                nick: player.nickname,
                text: `猜对了！+${bonus} 分`,
            })
            io.to(currentRoom).emit('scoreUpdate', room.players.map(p => ({
                nickname: p.nickname, score: p.score,
            })))
            clearInterval(room.timer)
            setTimeout(() => nextRound(room), 3000)
        }
    })

    socket.on('chatMessage', (text) => {
        const room = getRoom(currentRoom)
        if (!room) return
        io.to(currentRoom).emit('chatMessage', {
            type: 'chat',
            nick: currentNick,
            text,
        })
    })

    socket.on('disconnect', () => {
        if (!currentRoom) return
        const room = getRoom(currentRoom)
        if (!room) return

        room.players = room.players.filter(p => p.id !== socket.id)
        if (room.players.length === 0) {
            if (room.timer) clearInterval(room.timer)
            delete rooms[currentRoom]
            return
        }

        if (room.state === 'playing') {
            const drawer = room.players[room.drawerIndex]
            if (!drawer) {
                room.drawerIndex = 0
            }
            if (room.players.length < 2) {
                clearInterval(room.timer)
                room.state = 'waiting'
                io.to(currentRoom).emit('gameEnded', '人数不足，游戏结束')
                io.to(currentRoom).emit('playersUpdated', room.players)
                return
            }
        }

        if (room.state === 'waiting') {
            const wasHost = room.players.some(p => p.host)
            if (!wasHost && room.players.length > 0) {
                room.players[0].host = true
            }
        }

        io.to(currentRoom).emit('playersUpdated', room.players)
        io.to(currentRoom).emit('chatMessage', {
            type: 'system', text: `${currentNick} 离开了房间`,
        })
    })

    socket.on('leaveRoom', () => {
        if (!currentRoom) return
        const room = getRoom(currentRoom)
        socket.leave(currentRoom)
        if (room) {
            room.players = room.players.filter(p => p.id !== socket.id)
            if (room.players.length > 0) {
                if (room.state === 'waiting') {
                    const wasHost = room.players.some(p => p.host)
                    if (!wasHost) room.players[0].host = true
                }
                io.to(currentRoom).emit('playersUpdated', room.players)
                io.to(currentRoom).emit('chatMessage', {
                    type: 'system', text: `${currentNick} 离开了房间`,
                })
                if (room.state === 'playing' && room.players.length < 2) {
                    clearInterval(room.timer)
                    room.state = 'waiting'
                    io.to(currentRoom).emit('gameEnded', '人数不足，游戏结束')
                }
            } else {
                if (room.timer) clearInterval(room.timer)
                delete rooms[currentRoom]
            }
        }
        currentRoom = null
        currentNick = ''
        socket.emit('leftRoom')
    })

    socket.on('backToLobby', () => {
        const room = getRoom(currentRoom)
        if (!room) return
        room.state = 'waiting'
        room.round = 0
        room.drawerIndex = 0
        io.to(currentRoom).emit('backToLobby')
        io.to(currentRoom).emit('playersUpdated', room.players)
    })
})

function nextRound(room) {
    room.round++
    if (room.round > room.totalRounds) {
        room.state = 'finished'
        io.to(room.code).emit('gameEnded', room.players.map(p => ({
            nickname: p.nickname, score: p.score,
        })))
        return
    }

    if (room.drawerIndex >= room.players.length) room.drawerIndex = 0
    const drawer = room.players[room.drawerIndex]

    let word
    do {
        word = words[Math.floor(Math.random() * words.length)]
    } while (room.usedWords.includes(word))
    room.usedWords.push(word)
    room.word = word

    room.timeLeft = 60

    io.to(room.code).emit('newRound', {
        round: room.round,
        totalRounds: room.totalRounds,
        drawerId: drawer.id,
        drawerNickname: drawer.nickname,
        timeLeft: room.timeLeft,
        scores: room.players.map(p => ({ nickname: p.nickname, score: p.score })),
    })

    io.to(drawer.id).emit('yourTurn', word)

    if (room.timer) clearInterval(room.timer)
    room.timer = setInterval(() => {
        room.timeLeft--
        io.to(room.code).emit('timerUpdate', room.timeLeft)
        if (room.timeLeft <= 0) {
            clearInterval(room.timer)
            io.to(room.code).emit('chatMessage', {
                type: 'system', text: `时间到！答案是：${room.word}`,
            })
            setTimeout(() => nextRound(room), 3000)
        }
    }, 1000)
}

const PORT = process.env.PORT || 3000
server.listen(PORT, () => {
    console.log(`🎨 你画我猜服务器已启动: http://localhost:${PORT}`)
    console.log(`让朋友通过你的公网 IP 或 ngrok 访问即可联机`)
})
